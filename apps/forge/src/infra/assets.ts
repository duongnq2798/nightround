import { route } from '@forge/api';
import type { DemoDevices } from '../domain/demo/dataset';
import { field, list } from '../domain/json';
import { mapLimit } from '../domain/night-round';
import type { Setup } from '../domain/settings';
import type { DeviceInfo, DeviceRegistry, Identity, Logger, SettingsPort } from '../ports';
import { type Jira, JiraError, jiraAs, type Reply, success } from './jira';
import { errorText } from './jira-map';

/**
 * Jira Assets, every call as the user (spec §3.2, R15), after the Plan 2 S5 recipe: the workspace
 * ID from the service desk API, then the schema, types, attributes and objects under
 * /jsm/assets/workspace/{id}/v1, and AQL reads with POST /object/aql.
 */

/** The schema the wizard's Devices step builds (spec §4.3). */
export const ASSETS_SCHEMA = {
  name: 'Nightround Devices',
  key: 'NRDEV',
  description: 'Demo devices for Nightround: the fictional Corvane Medical products and lots.',
} as const;

const PRODUCT = 'Product';
const LOT = 'Lot';
/** The label attribute every object type starts with; a Lot's name is its lot number. */
const LABEL = 'Name';
const PRODUCT_TEXT = ['UDI-DI', 'Model', 'FDA product code', 'Markets'] as const;
/** Lot → Product, a reference attribute (S5: it needs `additionalValue`). */
const LOT_PRODUCT = 'Product';
/** Spec §4.3: with no reference type on the site, a Lot keeps the product's UDI-DI as text. */
const LOT_PRODUCT_UDI = 'Product UDI-DI';
const LOT_TEXT = ['Manufactured', 'Expiry', 'Quantity'] as const;
/** S5 verified text attributes only (type 0, default type 0 = Text), so every value is text. */
const TEXT_ATTRIBUTE = { type: 0, defaultTypeId: 0 } as const;
const REFERENCE_TYPE = 1;
/** Other schemas searched for a reference type to reuse. */
const REFERENCE_SCHEMAS = 5;
const AQL_PAGE = 100;
const AQL_PAGES = 10;
const CREATE_CONCURRENCY = 4;
const REASON_CHARS = 300;

interface Attribute {
  id: string;
  name: string;
  reference: boolean;
}

/** A 2xx body; otherwise a plain-English error naming the step, which the wizard shows. */
function assetsOk(reply: Reply, what: string): unknown {
  if (success(reply)) return reply.body;
  const message = field(reply.body, 'message');
  const detail = errorText(reply.body) || (typeof message === 'string' ? message : '');
  throw new JiraError(
    `Jira Assets refused to ${what} (HTTP ${reply.status}).${detail ? ` ${detail}` : ''}`,
    reply.status,
  );
}

const text = (value: unknown) =>
  typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';
const textOrNull = (value: unknown) => text(value) || null;
const unique = (values: string[]) => [...new Set(values)];
const quote = (value: string) => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
const aqlIn = (values: string[]) => `(${values.map(quote).join(', ')})`;

/** Body of the Lot → Product reference attribute; without `additionalValue` Jira answers 400 (S5). */
export function referenceAttribute(productTypeId: string, referenceTypeId: string) {
  return {
    name: LOT_PRODUCT,
    type: REFERENCE_TYPE,
    typeValue: productTypeId,
    additionalValue: referenceTypeId,
  };
}

/** The reference type ID of the first reference attribute among `attributes`, else null. */
export function referenceTypeFrom(attributes: unknown[]): string | null {
  for (const attribute of attributes) {
    const id = textOrNull(field(attribute, 'referenceType', 'id'));
    if (field(attribute, 'type') === REFERENCE_TYPE && id) return id;
  }
  return null;
}

/** An object type's attributes by name; the label attribute is also listed under "Name". */
function attributeMap(attributes: unknown[]): Map<string, Attribute> {
  const byName = new Map<string, Attribute>();
  for (const raw of attributes) {
    const attribute = {
      id: text(field(raw, 'id')),
      name: text(field(raw, 'name')),
      reference: field(raw, 'type') === REFERENCE_TYPE,
    };
    byName.set(attribute.name, attribute);
    if (field(raw, 'label') === true) byName.set(LABEL, attribute);
  }
  return byName;
}

export async function workspaceId(jira: Jira): Promise<string> {
  const body = assetsOk(
    await jira.request(route`/rest/servicedeskapi/assets/workspace`),
    'read the workspace',
  );
  const id = textOrNull(field(body, 'values', 0, 'workspaceId'));
  if (!id) throw new Error('This site has no Jira Assets workspace.');
  return id;
}

async function attributesOf(jira: Jira, wid: string, typeId: string) {
  const reply = await jira.request(
    route`/jsm/assets/workspace/${wid}/v1/objecttype/${typeId}/attributes`,
  );
  return attributeMap(list(assetsOk(reply, 'read the attributes of an object type')));
}

/** Every object an AQL query finds, with its attributes, page by page. */
async function aqlObjects(jira: Jira, wid: string, qlQuery: string): Promise<unknown[]> {
  const objects: unknown[] = [];
  for (let page = 0; page < AQL_PAGES; page++) {
    const reply = await jira.request(
      route`/jsm/assets/workspace/${wid}/v1/object/aql?startAt=${String(page * AQL_PAGE)}&maxResults=${String(AQL_PAGE)}&includeAttributes=true`,
      { method: 'POST', body: { qlQuery } },
    );
    const body = assetsOk(reply, 'search the objects');
    const values = list(field(body, 'values'));
    objects.push(...values);
    if (values.length < AQL_PAGE || field(body, 'isLast') === true) break;
  }
  return objects;
}

/** The first value of one attribute of an AQL object. */
function attributeValue(object: unknown, attribute: Attribute | undefined): unknown {
  if (!attribute) return undefined;
  const found = list(field(object, 'attributes')).find(
    (a) => text(field(a, 'objectTypeAttributeId')) === attribute.id,
  );
  return list(field(found, 'objectAttributeValues'))[0];
}

interface LotObject {
  lot: string;
  udiDi: string | null;
  productKey: string | null;
  productName: string | null;
  expiry: string | null;
}

interface ProductObject {
  key: string;
  udiDi: string | null;
  name: string;
  model: string;
}

function lotFrom(object: unknown, attributes: Map<string, Attribute>): LotObject {
  const product = attributes.get(LOT_PRODUCT);
  const reference = product?.reference ? attributeValue(object, product) : undefined;
  return {
    lot:
      text(field(object, 'label')) ||
      text(field(attributeValue(object, attributes.get(LABEL)), 'value')),
    udiDi: textOrNull(field(attributeValue(object, attributes.get(LOT_PRODUCT_UDI)), 'value')),
    productKey:
      textOrNull(field(reference, 'referencedObject', 'objectKey')) ??
      textOrNull(field(reference, 'searchValue')),
    productName:
      textOrNull(field(reference, 'referencedObject', 'label')) ??
      textOrNull(field(reference, 'displayValue')),
    expiry: textOrNull(field(attributeValue(object, attributes.get('Expiry')), 'value')),
  };
}

function productFrom(object: unknown, attributes: Map<string, Attribute>): ProductObject {
  return {
    key: text(field(object, 'objectKey')),
    udiDi: textOrNull(field(attributeValue(object, attributes.get('UDI-DI')), 'value')),
    name: text(field(object, 'label')),
    model: text(field(attributeValue(object, attributes.get('Model')), 'value')),
  };
}

/** Lots take their product (and UDI-DI) from the Product they reference, or by the UDI-DI they keep. */
function deviceInfoFrom(lots: LotObject[], products: ProductObject[]): DeviceInfo {
  const byKey = new Map(products.map((p) => [p.key, p]));
  const byUdi = new Map(products.flatMap((p) => (p.udiDi ? [[p.udiDi, p] as const] : [])));
  return {
    products: products.flatMap((p) =>
      p.udiDi ? [{ udiDi: p.udiDi, name: p.name, model: p.model }] : [],
    ),
    lots: lots.map((lot) => {
      const product =
        (lot.productKey ? byKey.get(lot.productKey) : undefined) ??
        (lot.udiDi ? byUdi.get(lot.udiDi) : undefined);
      return {
        lot: lot.lot,
        udiDi: lot.udiDi ?? product?.udiDi ?? null,
        productName: lot.productName ?? product?.name ?? null,
        expiry: lot.expiry,
      };
    }),
  };
}

/** The lots and products a query names, read from the wizard's Assets schema. */
async function assetsLookup(
  jira: Jira,
  devices: NonNullable<Setup['devices']>,
  query: { lots: string[]; udiDis: string[] },
): Promise<DeviceInfo> {
  const { schemaId, productTypeId, lotTypeId } = devices;
  if (!schemaId || !productTypeId || !lotTypeId) {
    throw new Error('The setup has no Assets schema IDs.');
  }
  if (query.lots.length === 0 && query.udiDis.length === 0) return { products: [], lots: [] };
  const wid = await workspaceId(jira);
  const [lotAttributes, productAttributes] = await Promise.all([
    attributesOf(jira, wid, lotTypeId),
    attributesOf(jira, wid, productTypeId),
  ]);
  const lots =
    query.lots.length === 0
      ? []
      : (
          await aqlObjects(
            jira,
            wid,
            `objectSchemaId = ${schemaId} AND objectType = "${LOT}" AND Name IN ${aqlIn(unique(query.lots))}`,
          )
        ).map((object) => lotFrom(object, lotAttributes));
  const udiDis = unique([...query.udiDis, ...lots.flatMap((l) => (l.udiDi ? [l.udiDi] : []))]);
  const keys = unique(lots.flatMap((l) => (l.productKey ? [l.productKey] : [])));
  const clauses = [
    ...(udiDis.length > 0 ? [`"UDI-DI" IN ${aqlIn(udiDis)}`] : []),
    ...(keys.length > 0 ? [`Key IN ${aqlIn(keys)}`] : []),
  ];
  const products =
    clauses.length === 0
      ? []
      : (
          await aqlObjects(
            jira,
            wid,
            `objectSchemaId = ${schemaId} AND objectType = "${PRODUCT}" AND ${
              clauses.length > 1 ? `(${clauses.join(' OR ')})` : clauses[0]
            }`,
          )
        ).map((object) => productFrom(object, productAttributes));
  return deviceInfoFrom(lots, products);
}

/**
 * The device registry the app reads. Writes always go to the SQL registry, as the app, so the Lots
 * tab keeps product names whatever happens to Assets. When the wizard set Assets up, reads try
 * Assets first, as the user; any error falls back to SQL and is logged.
 */
export class AssetsRegistry implements DeviceRegistry {
  constructor(
    private readonly sql: DeviceRegistry,
    private readonly settings: Pick<SettingsPort, 'setup'>,
    private readonly log: Logger,
    private readonly as: (identity: Identity) => Jira = jiraAs,
  ) {}

  async lookup(query: { lots: string[]; udiDis: string[] }): Promise<DeviceInfo> {
    try {
      const devices = (await this.settings.setup()).devices;
      if (devices?.registry === 'assets')
        return await assetsLookup(this.as('user'), devices, query);
    } catch (error) {
      this.log.warn('assets lookup failed, using the SQL registry', {
        reason: (error instanceof Error ? error.message : String(error)).slice(0, REASON_CHARS),
      });
    }
    return this.sql.lookup(query);
  }

  install(devices: DemoDevices): Promise<void> {
    return this.sql.install(devices);
  }

  clear(devices: DemoDevices): Promise<void> {
    return this.sql.clear(devices);
  }
}

/** Schemas a page while listing the site's object schemas. */
const SCHEMA_PAGE = 50;
/** A guard against a reply that never says it is the last page. */
const SCHEMA_PAGES = 200;

/** Every object schema of the site: an existing NRDEV may sit on any page. */
async function listSchemas(jira: Jira, wid: string): Promise<unknown[]> {
  const schemas: unknown[] = [];
  for (let page = 0; page < SCHEMA_PAGES; page++) {
    const reply = await jira.request(
      route`/jsm/assets/workspace/${wid}/v1/objectschema/list?startAt=${String(schemas.length)}&maxResults=${String(SCHEMA_PAGE)}`,
    );
    const body = assetsOk(reply, 'list the object schemas');
    const values = list(field(body, 'values'));
    schemas.push(...values);
    if (values.length === 0 || field(body, 'isLast') === true) break;
  }
  return schemas;
}

/** A reference type ID from the reference attributes of the site's other schemas, else null. */
async function siteReferenceType(
  jira: Jira,
  wid: string,
  schemas: unknown[],
  ownSchemaId: string,
): Promise<string | null> {
  const others = schemas
    .map((schema) => text(field(schema, 'id')))
    .filter((id) => id !== '' && id !== ownSchemaId)
    .slice(0, REFERENCE_SCHEMAS);
  for (const id of others) {
    const reply = await jira.request(
      route`/jsm/assets/workspace/${wid}/v1/objectschema/${id}/attributes`,
    );
    // A schema the user cannot read is skipped, not a failure.
    const found = success(reply) ? referenceTypeFrom(list(reply.body)) : null;
    if (found) return found;
  }
  return null;
}

/**
 * Builds the "Nightround Devices" schema with its Product and Lot types and the demo objects, as the
 * user (R15). Safe to repeat: whatever exists from an earlier run (the schema stays after Remove demo
 * data) is reused, and only what is missing is created. Throws with the step that failed.
 */
export async function installAssets(
  jira: Jira,
  devices: DemoDevices,
  log?: Logger,
): Promise<{ schemaId: string; productTypeId: string; lotTypeId: string }> {
  const wid = await workspaceId(jira);
  const schemas = await listSchemas(jira, wid);
  const existing = schemas.find((s) => field(s, 'objectSchemaKey') === ASSETS_SCHEMA.key);
  const schemaId = existing
    ? text(field(existing, 'id'))
    : text(
        field(
          assetsOk(
            await jira.request(route`/jsm/assets/workspace/${wid}/v1/objectschema/create`, {
              method: 'POST',
              body: {
                name: ASSETS_SCHEMA.name,
                objectSchemaKey: ASSETS_SCHEMA.key,
                description: ASSETS_SCHEMA.description,
              },
            }),
            'create the schema',
          ),
          'id',
        ),
      );

  const types = list(
    assetsOk(
      await jira.request(
        route`/jsm/assets/workspace/${wid}/v1/objectschema/${schemaId}/objecttypes/flat`,
      ),
      'list the object types',
    ),
  );
  let iconId: string | null = null;
  const typeId = async (name: string) => {
    const found = types.find((t) => field(t, 'name') === name);
    if (found) return text(field(found, 'id'));
    if (iconId === null) {
      const icons = assetsOk(
        await jira.request(route`/jsm/assets/workspace/${wid}/v1/icon/global`),
        'list the icons',
      );
      iconId = text(field(icons, 0, 'id'));
    }
    const created = await jira.request(route`/jsm/assets/workspace/${wid}/v1/objecttype/create`, {
      method: 'POST',
      body: { name, iconId, objectSchemaId: schemaId },
    });
    return text(field(assetsOk(created, `create the ${name} type`), 'id'));
  };
  const productTypeId = await typeId(PRODUCT);
  const lotTypeId = await typeId(LOT);

  const addAttribute = async (
    typeIdOf: string,
    attributes: Map<string, Attribute>,
    body: { name: string } & Record<string, unknown>,
  ) => {
    const reply = await jira.request(
      route`/jsm/assets/workspace/${wid}/v1/objecttypeattribute/${typeIdOf}`,
      { method: 'POST', body },
    );
    if (success(reply)) {
      attributes.set(body.name, {
        id: text(field(reply.body, 'id')),
        name: body.name,
        reference: body.type === REFERENCE_TYPE,
      });
    }
    return reply;
  };
  const ensureText = async (typeIdOf: string, attributes: Map<string, Attribute>, name: string) => {
    if (attributes.has(name)) return;
    assetsOk(
      await addAttribute(typeIdOf, attributes, { name, ...TEXT_ATTRIBUTE }),
      `create the ${name} attribute`,
    );
  };

  const productAttributes = await attributesOf(jira, wid, productTypeId);
  for (const name of PRODUCT_TEXT) await ensureText(productTypeId, productAttributes, name);

  const lotAttributes = await attributesOf(jira, wid, lotTypeId);
  if (!lotAttributes.has(LOT_PRODUCT) && !lotAttributes.has(LOT_PRODUCT_UDI)) {
    const referenceType = await siteReferenceType(jira, wid, schemas, schemaId);
    const made = referenceType
      ? await addAttribute(
          lotTypeId,
          lotAttributes,
          referenceAttribute(productTypeId, referenceType),
        )
      : null;
    if (made && success(made)) {
      log?.info('assets lot product attribute', { path: 'reference' });
    } else {
      const reason = made
        ? `Jira refused the reference attribute (HTTP ${made.status}) ${errorText(made.body)}`
        : 'no reference type found on the site';
      log?.info('assets lot product attribute', {
        path: 'text',
        reason: reason.trim().slice(0, REASON_CHARS),
      });
      await ensureText(lotTypeId, lotAttributes, LOT_PRODUCT_UDI);
    }
  }
  for (const name of LOT_TEXT) await ensureText(lotTypeId, lotAttributes, name);
  const productLink = lotAttributes.get(LOT_PRODUCT) ?? lotAttributes.get(LOT_PRODUCT_UDI);

  const createObject = async (
    objectTypeId: string,
    attributes: Map<string, Attribute>,
    values: [name: string, value: string][],
    what: string,
  ) => {
    const reply = await jira.request(route`/jsm/assets/workspace/${wid}/v1/object/create`, {
      method: 'POST',
      body: {
        objectTypeId,
        attributes: values.map(([name, value]) => {
          const attribute = attributes.get(name);
          if (!attribute) throw new Error(`The ${name} attribute is missing in Jira Assets.`);
          return { objectTypeAttributeId: attribute.id, objectAttributeValues: [{ value }] };
        }),
      },
    });
    return assetsOk(reply, what);
  };
  const labelOf = (object: unknown) => text(field(object, 'label'));

  const productKeys = new Map(
    (await aqlObjects(jira, wid, `objectSchemaId = ${schemaId} AND objectType = "${PRODUCT}"`)).map(
      (object) => [labelOf(object), text(field(object, 'objectKey'))],
    ),
  );
  await mapLimit(
    devices.products.filter((p) => !productKeys.has(p.name)),
    CREATE_CONCURRENCY,
    async (p) => {
      const created = await createObject(
        productTypeId,
        productAttributes,
        [
          [LABEL, p.name],
          ['UDI-DI', p.udiDi],
          ['Model', p.model],
          ['FDA product code', p.fdaCode],
          ['Markets', p.markets],
        ],
        `create the product ${p.name}`,
      );
      productKeys.set(p.name, text(field(created, 'objectKey')));
    },
  );

  const lotNames = new Set(
    (await aqlObjects(jira, wid, `objectSchemaId = ${schemaId} AND objectType = "${LOT}"`)).map(
      labelOf,
    ),
  );
  const productNames = new Map(devices.products.map((p) => [p.udiDi, p.name]));
  await mapLimit(
    devices.lots.filter((l) => !lotNames.has(l.lot)),
    CREATE_CONCURRENCY,
    async (l) => {
      const productKey = productKeys.get(productNames.get(l.udiDi) ?? '');
      const product = productLink?.reference ? productKey : l.udiDi;
      if (!productLink || !product) throw new Error(`Lot ${l.lot} has no product in Jira Assets.`);
      await createObject(
        lotTypeId,
        lotAttributes,
        [
          [LABEL, l.lot],
          [productLink.name, product],
          ['Manufactured', l.manufactured],
          ['Expiry', l.expiry],
          ['Quantity', String(l.quantity)],
        ],
        `create the lot ${l.lot}`,
      );
    },
  );
  return { schemaId, productTypeId, lotTypeId };
}
