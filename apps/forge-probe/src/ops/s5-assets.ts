import { route } from '@forge/api';
import { field, type Jira, list, ok, type Reply } from '../http';
import type { Op } from '../op';

const SCHEMA_KEY = 'NRPROBE';
const GTIN = '09520000123451';

async function workspaceId(jira: Jira): Promise<string> {
  const body = ok<unknown>(
    await jira.request(route`/rest/servicedeskapi/assets/workspace`),
    'Assets workspace',
  );
  const id = field(body, 'values', 0, 'workspaceId');
  if (typeof id !== 'string') throw new Error('No Assets workspace on this site');
  return id;
}

async function findSchema(jira: Jira, wid: string): Promise<string | null> {
  const reply = await jira.request(route`/jsm/assets/workspace/${wid}/v1/objectschema/list`);
  const match = list(field(reply.body, 'values')).find(
    (s) => field(s, 'objectSchemaKey') === SCHEMA_KEY,
  );
  return match ? String(field(match, 'id')) : null;
}

async function labelAttributeId(jira: Jira, wid: string, typeId: string): Promise<string> {
  const attributes = list(
    ok(
      await jira.request(route`/jsm/assets/workspace/${wid}/v1/objecttype/${typeId}/attributes`),
      'object type attributes',
    ),
  );
  const label = attributes.find((a) => field(a, 'label') === true || field(a, 'name') === 'Name');
  return String(field(label, 'id'));
}

async function aql(jira: Jira, wid: string, qlQuery: string) {
  const reply = await jira.request(
    route`/jsm/assets/workspace/${wid}/v1/object/aql?startAt=0&maxResults=25&includeAttributes=true`,
    { method: 'POST', body: { qlQuery } },
  );
  return {
    status: reply.status,
    count: list(field(reply.body, 'values')).length,
    error: reply.status >= 300 ? reply.body : undefined,
  };
}

export const s5Ops: Record<string, Op> = {
  's5-assets': async (jira, args) => {
    const steps: { step: string; status: number; detail?: unknown }[] = [];
    const record = (step: string, reply: Reply, detail?: unknown) => {
      const good = reply.status >= 200 && reply.status < 300;
      steps.push({ step, status: reply.status, detail: good ? detail : reply.body });
      return good;
    };
    const wid = await workspaceId(jira);

    let schemaId = await findSchema(jira, wid);
    if (schemaId) {
      steps.push({ step: 'reuse schema', status: 200, detail: { id: schemaId } });
    } else {
      const schema = await jira.request(
        route`/jsm/assets/workspace/${wid}/v1/objectschema/create`,
        {
          method: 'POST',
          body: {
            name: 'Nightround Probe Devices',
            objectSchemaKey: SCHEMA_KEY,
            description: 'Spike S5 probe. Safe to delete.',
          },
        },
      );
      if (!record('create schema', schema, { id: field(schema.body, 'id') })) return { steps };
      schemaId = String(field(schema.body, 'id'));
    }

    const icons = await jira.request(route`/jsm/assets/workspace/${wid}/v1/icon/global`);
    if (!record('list icons', icons)) return { steps };
    const iconId = String(field(icons.body, 0, 'id'));

    const createType = (name: string) =>
      jira.request(route`/jsm/assets/workspace/${wid}/v1/objecttype/create`, {
        method: 'POST',
        body: { name, iconId, objectSchemaId: schemaId },
      });
    const createAttribute = (typeId: string, body: unknown) =>
      jira.request(route`/jsm/assets/workspace/${wid}/v1/objecttypeattribute/${typeId}`, {
        method: 'POST',
        body,
      });
    const createObject = (typeId: string, values: [string, string][]) =>
      jira.request(route`/jsm/assets/workspace/${wid}/v1/object/create`, {
        method: 'POST',
        body: {
          objectTypeId: typeId,
          attributes: values.map(([attributeId, value]) => ({
            objectTypeAttributeId: attributeId,
            objectAttributeValues: [{ value }],
          })),
        },
      });

    const productType = await createType('Product');
    if (!record('create Product type', productType, { id: field(productType.body, 'id') })) {
      return { steps };
    }
    const productTypeId = String(field(productType.body, 'id'));
    const udi = await createAttribute(productTypeId, { name: 'UDI-DI', type: 0, defaultTypeId: 0 });
    if (!record('create UDI-DI text attribute', udi, { id: field(udi.body, 'id') }))
      return { steps };
    const productNameId = await labelAttributeId(jira, wid, productTypeId);
    const product = await createObject(productTypeId, [
      [productNameId, 'Corvane Tidal'],
      [String(field(udi.body, 'id')), GTIN],
    ]);
    if (!record('create Product object', product, { key: field(product.body, 'objectKey') })) {
      return { steps };
    }

    const lotType = await createType('Lot');
    if (!record('create Lot type', lotType, { id: field(lotType.body, 'id') })) return { steps };
    const lotTypeId = String(field(lotType.body, 'id'));
    // Spec §4.3: Lot references Product. `referenceBody` lets a rerun try another attribute shape.
    const referenceBody = args.referenceBody ?? {
      name: 'Product',
      type: 1,
      typeValue: productTypeId,
    };
    const reference = await createAttribute(lotTypeId, referenceBody);
    const referenceWorks = record('create Product reference attribute', reference, {
      id: field(reference.body, 'id'),
    });
    const productAttribute = referenceWorks
      ? reference
      : await createAttribute(lotTypeId, { name: 'Product UDI-DI', type: 0, defaultTypeId: 0 });
    if (
      !referenceWorks &&
      !record('create Product UDI-DI text attribute (fallback)', productAttribute)
    ) {
      return { steps };
    }
    const lotNameId = await labelAttributeId(jira, wid, lotTypeId);
    const lot = await createObject(lotTypeId, [
      [lotNameId, '2406A'],
      [
        String(field(productAttribute.body, 'id')),
        referenceWorks ? String(field(product.body, 'objectKey')) : GTIN,
      ],
    ]);
    if (!record('create Lot object', lot, { key: field(lot.body, 'objectKey') })) return { steps };

    return {
      schemaId,
      referenceWorks,
      steps,
      productByGtin: await aql(
        jira,
        wid,
        `objectSchemaId = ${schemaId} AND objectType = "Product" AND "UDI-DI" = "${GTIN}"`,
      ),
      lotByNumber: await aql(
        jira,
        wid,
        `objectSchemaId = ${schemaId} AND objectType = "Lot" AND Name = "2406A"`,
      ),
    };
  },

  // Retries the Lot -> Product reference on the existing probe types, so no type is created twice.
  // Without `referenceTypeId`, takes the reference type that other schemas' reference attributes use.
  's5-reference': async (jira, args) => {
    const wid = await workspaceId(jira);
    const schemaId = await findSchema(jira, wid);
    if (!schemaId) throw new Error('No probe schema; run s5-assets first');
    const schemas = list(
      field(
        await jira.request(route`/jsm/assets/workspace/${wid}/v1/objectschema/list`),
        'body',
        'values',
      ),
    );
    const seen: unknown[] = [];
    for (const s of schemas.filter((s) => String(field(s, 'id')) !== schemaId)) {
      const attributes = await jira.request(
        route`/jsm/assets/workspace/${wid}/v1/objectschema/${String(field(s, 'id'))}/attributes`,
      );
      for (const a of list(attributes.body).filter((a) => field(a, 'type') === 1)) {
        seen.push({
          schema: field(s, 'objectSchemaKey'),
          name: field(a, 'name'),
          referenceType: field(a, 'referenceType'),
          referenceObjectTypeId: field(a, 'referenceObjectTypeId'),
          typeValue: field(a, 'typeValue'),
          additionalValue: field(a, 'additionalValue'),
        });
      }
      if (seen.length >= 5) break;
    }
    const referenceTypeId =
      typeof args.referenceTypeId === 'string'
        ? args.referenceTypeId
        : (field(seen[0], 'referenceType', 'id') ?? undefined);
    const discovery = {
      // GET /config/referencetype needs read:cmdb-config:jira; asUser without it throws "Authentication Required".
      seen: seen.slice(0, 5),
    };
    if (typeof referenceTypeId !== 'string' && typeof referenceTypeId !== 'number')
      return { discovery, error: 'No reference type id found' };

    const types = list(
      ok(
        await jira.request(
          route`/jsm/assets/workspace/${wid}/v1/objectschema/${schemaId}/objecttypes/flat`,
        ),
        'probe object types',
      ),
    );
    const typeId = (name: string) =>
      String(
        field(
          types.find((t) => field(t, 'name') === name),
          'id',
        ),
      );
    const productTypeId = typeId('Product');
    const lotTypeId = typeId('Lot');
    const body = args.referenceBody ?? {
      name: 'Product',
      type: 1,
      typeValue: productTypeId,
      additionalValue: String(referenceTypeId),
    };
    const reference = await jira.request(
      route`/jsm/assets/workspace/${wid}/v1/objecttypeattribute/${lotTypeId}`,
      { method: 'POST', body },
    );
    if (reference.status >= 300) {
      return { discovery, body, reference: { status: reference.status, error: reference.body } };
    }
    const products = await aql(
      jira,
      wid,
      `objectSchemaId = ${schemaId} AND objectType = "Product"`,
    );
    const productKey = field(
      await jira.request(route`/jsm/assets/workspace/${wid}/v1/object/aql?startAt=0&maxResults=1`, {
        method: 'POST',
        body: { qlQuery: `objectSchemaId = ${schemaId} AND objectType = "Product"` },
      }),
      'body',
      'values',
      0,
      'objectKey',
    );
    const lot = await jira.request(route`/jsm/assets/workspace/${wid}/v1/object/create`, {
      method: 'POST',
      body: {
        objectTypeId: lotTypeId,
        attributes: [
          {
            objectTypeAttributeId: await labelAttributeId(jira, wid, lotTypeId),
            objectAttributeValues: [{ value: '2406B' }],
          },
          {
            objectTypeAttributeId: String(field(reference.body, 'id')),
            objectAttributeValues: [{ value: String(productKey) }],
          },
        ],
      },
    });
    return {
      discovery,
      body,
      reference: { status: reference.status, id: field(reference.body, 'id') },
      products,
      lot: {
        status: lot.status,
        key: field(lot.body, 'objectKey'),
        error: lot.status >= 300 ? lot.body : undefined,
      },
      lotByProductLabel: await aql(
        jira,
        wid,
        `objectSchemaId = ${schemaId} AND objectType = "Lot" AND Product = "Corvane Tidal"`,
      ),
      lotByProductUdi: await aql(
        jira,
        wid,
        `objectSchemaId = ${schemaId} AND objectType = "Lot" AND Product."UDI-DI" = "${GTIN}"`,
      ),
    };
  },

  's5-read': async (jira) => {
    const wid = await workspaceId(jira);
    const schemaId = await findSchema(jira, wid);
    return {
      schemaFound: schemaId !== null,
      productByGtin: schemaId
        ? await aql(jira, wid, `objectSchemaId = ${schemaId} AND "UDI-DI" = "${GTIN}"`)
        : null,
    };
  },

  's5-cleanup': async (jira) => {
    const wid = await workspaceId(jira);
    const schemaId = await findSchema(jira, wid);
    if (!schemaId) return { deleted: false, reason: 'no probe schema' };
    const reply = await jira.request(
      route`/jsm/assets/workspace/${wid}/v1/objectschema/${schemaId}`,
      {
        method: 'DELETE',
      },
    );
    return { deleted: reply.status < 300, status: reply.status };
  },
};
