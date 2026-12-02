import { describe, expect, it } from 'vitest';
import { CORVANE_DEVICES } from '../../src/domain/demo/dataset';
import { parseSetup } from '../../src/domain/settings';
import {
  AssetsRegistry,
  installAssets,
  referenceAttribute,
  referenceTypeFrom,
} from '../../src/infra/assets';
import type { DeviceInfo, DeviceRegistry } from '../../src/ports';
import { FakeDevices, MemoryLog } from '../fakes';
import { fakeJira, type JiraCall, okReply } from './fake-jira';

const WS = '/jsm/assets/workspace/ws-1/v1';
const qlOf = (call: JiraCall) => String((call.body as { qlQuery?: string }).qlQuery ?? '');

describe('referenceAttribute', () => {
  // Plan 2 S5: without additionalValue Jira answered 400 with empty errors.
  it('carries the reference type as additionalValue', () => {
    expect(referenceAttribute('71', '5')).toEqual({
      name: 'Product',
      type: 1,
      typeValue: '71',
      additionalValue: '5',
    });
  });

  it('takes the reference type of an existing reference attribute, else none', () => {
    expect(
      referenceTypeFrom([
        { id: '1', name: 'Owner', type: 2 },
        { id: '2', name: 'Depends On', type: 1, referenceType: { id: 5, name: 'Depends on' } },
      ]),
    ).toBe('5');
    expect(referenceTypeFrom([{ id: '1', name: 'Owner', type: 2 }])).toBeNull();
  });
});

describe('AssetsRegistry.lookup', () => {
  const assetsSetup = parseSetup({
    devices: { registry: 'assets', schemaId: '7', productTypeId: '71', lotTypeId: '72' },
  });
  const settings = (setup = assetsSetup) => ({ setup: async () => setup });

  const lotAttributes = [
    { id: '720', name: 'Name', label: true },
    { id: '721', name: 'Product', type: 1 },
    { id: '722', name: 'Manufactured', type: 0 },
    { id: '723', name: 'Expiry', type: 0 },
  ];
  const productAttributes = [
    { id: '710', name: 'Name', label: true },
    { id: '711', name: 'UDI-DI', type: 0 },
    { id: '712', name: 'Model', type: 0 },
  ];
  const value = (id: string, v: unknown) => ({
    objectTypeAttributeId: id,
    objectAttributeValues: [v],
  });
  const lot2406A = {
    objectKey: 'NRDEV-3',
    label: '2406A',
    attributes: [
      value('720', { value: '2406A' }),
      value('721', {
        displayValue: 'Corvane Tidal',
        referencedObject: { objectKey: 'NRDEV-1', label: 'Corvane Tidal' },
      }),
      value('723', { value: '2027-06-30' }),
    ],
  };
  const tidal = {
    objectKey: 'NRDEV-1',
    label: 'Corvane Tidal',
    attributes: [value('711', { value: '09520000123451' }), value('712', { value: 'CT-100' })],
  };

  function server(call: JiraCall) {
    if (call.path === '/rest/servicedeskapi/assets/workspace') {
      return okReply({ values: [{ workspaceId: 'ws-1' }] });
    }
    if (call.path === `${WS}/objecttype/72/attributes`) return okReply(lotAttributes);
    if (call.path === `${WS}/objecttype/71/attributes`) return okReply(productAttributes);
    if (call.path.startsWith(`${WS}/object/aql?`)) {
      const ql = qlOf(call);
      if (ql.includes('objectType = "Lot"')) return okReply({ values: [lot2406A], isLast: true });
      if (ql.includes('objectType = "Product"')) return okReply({ values: [tidal], isLast: true });
    }
    return { status: 404, body: { errorMessages: ['Not found.'] } };
  }

  it('maps AQL replies to DeviceInfo, reading Assets as the user', async () => {
    const jira = fakeJira(server);
    const registry = new AssetsRegistry(new FakeDevices(), settings(), new MemoryLog(), jira.as);
    const info = await registry.lookup({ lots: ['2406A', '2406Z'], udiDis: [] });
    expect(info).toEqual<DeviceInfo>({
      products: [{ udiDi: '09520000123451', name: 'Corvane Tidal', model: 'CT-100' }],
      lots: [
        {
          lot: '2406A',
          udiDi: '09520000123451',
          productName: 'Corvane Tidal',
          expiry: '2027-06-30',
        },
      ],
    });
    expect(jira.calls.every((c) => c.as === 'user')).toBe(true);
    const aql = jira.calls.filter((c) => c.path.startsWith(`${WS}/object/aql?`)).map(qlOf);
    expect(aql).toEqual([
      'objectSchemaId = 7 AND objectType = "Lot" AND Name IN ("2406A", "2406Z")',
      'objectSchemaId = 7 AND objectType = "Product" AND Key IN ("NRDEV-1")',
    ]);
  });

  it('asks for products by UDI-DI when the query names one', async () => {
    const jira = fakeJira(server);
    const registry = new AssetsRegistry(new FakeDevices(), settings(), new MemoryLog(), jira.as);
    const info = await registry.lookup({ lots: [], udiDis: ['09520000123451'] });
    expect(info.products).toEqual([
      { udiDi: '09520000123451', name: 'Corvane Tidal', model: 'CT-100' },
    ]);
    expect(jira.calls.filter((c) => c.path.startsWith(`${WS}/object/aql?`)).map(qlOf)).toEqual([
      'objectSchemaId = 7 AND objectType = "Product" AND "UDI-DI" IN ("09520000123451")',
    ]);
  });

  it('reads the UDI-DI a Lot keeps as text when it has no Product reference', async () => {
    const textLot = {
      objectKey: 'NRDEV-4',
      label: '2406B',
      attributes: [value('725', { value: '09520000123451' })],
    };
    const jira = fakeJira((call) => {
      if (call.path === `${WS}/objecttype/72/attributes`) {
        return okReply([
          { id: '720', name: 'Name', label: true },
          { id: '725', name: 'Product UDI-DI', type: 0 },
        ]);
      }
      if (call.path.startsWith(`${WS}/object/aql?`) && qlOf(call).includes('"Lot"')) {
        return okReply({ values: [textLot], isLast: true });
      }
      return server(call);
    });
    const registry = new AssetsRegistry(new FakeDevices(), settings(), new MemoryLog(), jira.as);
    const info = await registry.lookup({ lots: ['2406B'], udiDis: [] });
    expect(info.lots).toEqual([
      { lot: '2406B', udiDi: '09520000123451', productName: 'Corvane Tidal', expiry: null },
    ]);
  });

  it('uses the SQL registry when the wizard chose it, without calling Jira', async () => {
    const sql = new FakeDevices();
    await sql.install(CORVANE_DEVICES);
    const jira = fakeJira(server);
    const registry = new AssetsRegistry(
      sql,
      settings(parseSetup({ devices: { registry: 'sql', reason: 'no Assets' } })),
      new MemoryLog(),
      jira.as,
    );
    const info = await registry.lookup({ lots: ['2406A'], udiDis: [] });
    expect(info.lots[0]?.productName).toBe('Corvane Tidal');
    expect(jira.calls).toHaveLength(0);
  });

  it('falls back to the SQL registry on any Assets error, and logs it', async () => {
    const sql = new FakeDevices();
    await sql.install(CORVANE_DEVICES);
    const log = new MemoryLog();
    const jira = fakeJira(() => ({ status: 401, body: { errorMessages: ['Unauthorized.'] } }));
    const registry = new AssetsRegistry(sql, settings(), log, jira.as);
    const info = await registry.lookup({ lots: ['2406A'], udiDis: [] });
    expect(info.lots).toEqual([
      { lot: '2406A', udiDi: '09520000123451', productName: 'Corvane Tidal', expiry: '2027-06-30' },
    ]);
    expect(log.lines).toEqual([
      {
        level: 'warn',
        message: 'assets lookup failed, using the SQL registry',
        data: { reason: expect.stringMatching(/HTTP 401/) },
      },
    ]);
  });

  it('writes and clears through the SQL registry', async () => {
    const sql = new FakeDevices();
    const jira = fakeJira(server);
    const registry: DeviceRegistry = new AssetsRegistry(sql, settings(), new MemoryLog(), jira.as);
    await registry.install(CORVANE_DEVICES);
    await registry.clear(CORVANE_DEVICES);
    expect(sql.installed).toHaveLength(1);
    expect(sql.cleared).toHaveLength(1);
    expect(jira.calls).toHaveLength(0);
  });
});

/** A small Jira Assets: schemas, object types with their attributes, and objects. */
class FakeAssets {
  schemas: { id: string; objectSchemaKey: string; name: string }[] = [
    { id: '1', objectSchemaKey: 'ITSM', name: 'Services' },
  ];
  otherAttributes: unknown[] = [
    { id: '9', name: 'Depends On', type: 1, referenceType: { id: '5', name: 'Depends on' } },
  ];
  types: { id: string; name: string; schemaId: string }[] = [];
  attributes = new Map<string, Record<string, unknown>[]>();
  objects: { typeId: string; objectKey: string; label: string; values: Record<string, string> }[] =
    [];
  schemaPage = 50;
  private next = 100;

  answer = (call: JiraCall) => {
    const id = () => String(++this.next);
    const body = (call.body ?? {}) as Record<string, unknown>;
    const path = call.path;
    if (path === '/rest/servicedeskapi/assets/workspace') {
      return okReply({ values: [{ workspaceId: 'ws-1' }] });
    }
    if (path.startsWith(`${WS}/objectschema/list?`)) {
      const query = new URLSearchParams(path.split('?')[1]);
      const start = Number(query.get('startAt'));
      const size = Math.min(Number(query.get('maxResults')), this.schemaPage);
      return okReply({
        startAt: start,
        maxResults: size,
        isLast: start + size >= this.schemas.length,
        values: this.schemas.slice(start, start + size),
      });
    }
    if (path === `${WS}/objectschema/create`) {
      const schema = {
        id: id(),
        objectSchemaKey: String(body.objectSchemaKey),
        name: String(body.name),
      };
      this.schemas.push(schema);
      return { status: 201, body: schema };
    }
    if (path === `${WS}/icon/global`) return okReply([{ id: '13', name: 'Box' }]);
    if (path === `${WS}/objecttype/create`) {
      const type = { id: id(), name: String(body.name), schemaId: String(body.objectSchemaId) };
      this.types.push(type);
      this.attributes.set(type.id, [{ id: id(), name: 'Name', label: true, type: 0 }]);
      return { status: 201, body: type };
    }
    let m = path.match(/^.*\/objectschema\/(\w+)\/objecttypes\/flat$/);
    if (m) return okReply(this.types.filter((t) => t.schemaId === m?.[1]));
    m = path.match(/^.*\/objectschema\/(\w+)\/attributes$/);
    if (m) return okReply(m[1] === '1' ? this.otherAttributes : []);
    m = path.match(/^.*\/objecttype\/(\w+)\/attributes$/);
    if (m) return okReply(this.attributes.get(m[1] ?? '') ?? []);
    m = path.match(/^.*\/objecttypeattribute\/(\w+)$/);
    if (m) {
      if (body.type === 1 && body.additionalValue === undefined) {
        return { status: 400, body: { errorMessages: [], errors: {} } };
      }
      const attribute = { ...body, id: id() };
      this.attributes.get(m[1] ?? '')?.push(attribute);
      return { status: 201, body: attribute };
    }
    if (path.startsWith(`${WS}/object/aql?`)) {
      const type = this.types.find((t) => qlOf(call).includes(`objectType = "${t.name}"`));
      const values = this.objects
        .filter((o) => o.typeId === type?.id)
        .map((o) => ({ objectKey: o.objectKey, label: o.label }));
      return okReply({ values, isLast: true });
    }
    if (path === `${WS}/object/create`) {
      const typeId = String(body.objectTypeId);
      const names = new Map(
        (this.attributes.get(typeId) ?? []).map((a) => [String(a.id), String(a.name)]),
      );
      const values: Record<string, string> = {};
      for (const a of (body.attributes ?? []) as {
        objectTypeAttributeId: string;
        objectAttributeValues: { value: string }[];
      }[]) {
        values[names.get(a.objectTypeAttributeId) ?? '?'] = a.objectAttributeValues[0]?.value ?? '';
      }
      const object = {
        typeId,
        objectKey: `NRDEV-${this.objects.length + 1}`,
        label: values.Name ?? '',
        values,
      };
      this.objects.push(object);
      return { status: 201, body: { id: id(), objectKey: object.objectKey } };
    }
    return { status: 404, body: { errorMessages: [`No route ${path}`] } };
  };

  typeNamed(name: string) {
    return this.types.find((t) => t.name === name);
  }
  attributeNames(typeName: string) {
    return (this.attributes.get(this.typeNamed(typeName)?.id ?? '') ?? []).map((a) => a.name);
  }
}

describe('installAssets', () => {
  it('builds the Nightround Devices schema with a Lot→Product reference, as the user', async () => {
    const assets = new FakeAssets();
    const jira = fakeJira(assets.answer);
    const ids = await installAssets(jira.as('user'), CORVANE_DEVICES);

    expect(assets.schemas.find((s) => s.objectSchemaKey === 'NRDEV')).toMatchObject({
      id: ids.schemaId,
      name: 'Nightround Devices',
    });
    expect(ids.productTypeId).toBe(assets.typeNamed('Product')?.id);
    expect(ids.lotTypeId).toBe(assets.typeNamed('Lot')?.id);
    expect(assets.attributeNames('Product')).toEqual([
      'Name',
      'UDI-DI',
      'Model',
      'FDA product code',
      'Markets',
    ]);
    expect(assets.attributeNames('Lot')).toEqual([
      'Name',
      'Product',
      'Manufactured',
      'Expiry',
      'Quantity',
    ]);
    const reference = jira.calls.find(
      (c) => c.path.includes('/objecttypeattribute/') && (c.body as { type?: number }).type === 1,
    );
    expect(reference?.body).toEqual(referenceAttribute(ids.productTypeId, '5'));

    const lots = assets.objects.filter((o) => o.typeId === ids.lotTypeId);
    const products = assets.objects.filter((o) => o.typeId === ids.productTypeId);
    expect(products.map((p) => p.values)).toContainEqual({
      Name: 'Corvane Tidal',
      'UDI-DI': '09520000123451',
      Model: 'CT-100',
      'FDA product code': 'LZG',
      Markets: 'US, EU',
    });
    expect(lots).toHaveLength(6);
    const tidalKey = products.find((p) => p.label === 'Corvane Tidal')?.objectKey;
    expect(lots.find((l) => l.label === '2406A')?.values).toEqual({
      Name: '2406A',
      Product: tidalKey,
      Manufactured: '2024-06-11',
      Expiry: '2027-06-30',
      Quantity: '4800',
    });
    expect(jira.calls.every((c) => c.as === 'user')).toBe(true);
  });

  it('is safe to repeat: a second run reuses the schema, types, attributes and objects', async () => {
    const assets = new FakeAssets();
    const first = await installAssets(fakeJira(assets.answer).as('user'), CORVANE_DEVICES);
    const jira = fakeJira(assets.answer);
    const second = await installAssets(jira.as('user'), CORVANE_DEVICES);
    expect(second).toEqual(first);
    expect(
      jira.calls.filter((c) => c.method === 'POST' && !c.path.includes('/object/aql')),
    ).toEqual([]);
    expect(assets.objects).toHaveLength(8);
  });

  it('finds an existing NRDEV schema on a later page of the schema list', async () => {
    const assets = new FakeAssets();
    assets.schemas = Array.from({ length: 120 }, (_, i) => ({
      id: String(i + 1),
      objectSchemaKey: i === 104 ? 'NRDEV' : `S${i}`,
      name: `Schema ${i}`,
    }));
    const jira = fakeJira(assets.answer);
    const ids = await installAssets(jira.as('user'), CORVANE_DEVICES);
    expect(ids.schemaId).toBe('105');
    expect(jira.calls.some((c) => c.path === `${WS}/objectschema/create`)).toBe(false);
    const pages = jira.calls.filter((c) => c.path.startsWith(`${WS}/objectschema/list?`));
    expect(pages.map((c) => c.path.split('?')[1])).toEqual([
      'startAt=0&maxResults=50',
      'startAt=50&maxResults=50',
      'startAt=100&maxResults=50',
    ]);
  });

  it('logs the reference path when the Lot to Product reference is made', async () => {
    const log = new MemoryLog();
    await installAssets(fakeJira(new FakeAssets().answer).as('user'), CORVANE_DEVICES, log);
    expect(log.lines).toEqual([
      { level: 'info', message: 'assets lot product attribute', data: { path: 'reference' } },
    ]);
  });

  it('logs the text path with a reason cut to 300 characters when the reference is refused', async () => {
    const assets = new FakeAssets();
    const log = new MemoryLog();
    const jira = fakeJira((call) =>
      call.path.includes('/objecttypeattribute/') && (call.body as { type?: number }).type === 1
        ? { status: 400, body: { errorMessages: ['x'.repeat(500)] } }
        : assets.answer(call),
    );
    await installAssets(jira.as('user'), CORVANE_DEVICES, log);
    const [line] = log.lines;
    expect(log.lines).toHaveLength(1);
    expect(line?.data?.path).toBe('text');
    expect(String(line?.data?.reason)).toHaveLength(300);
    expect(String(line?.data?.reason)).toContain('HTTP 400');
  });

  it('keeps the product’s UDI-DI as text on Lot when no reference type is found', async () => {
    const assets = new FakeAssets();
    assets.otherAttributes = [];
    const log = new MemoryLog();
    const ids = await installAssets(fakeJira(assets.answer).as('user'), CORVANE_DEVICES, log);
    expect(log.lines[0]?.data).toEqual({
      path: 'text',
      reason: 'no reference type found on the site',
    });
    expect(assets.attributeNames('Lot')).toEqual([
      'Name',
      'Product UDI-DI',
      'Manufactured',
      'Expiry',
      'Quantity',
    ]);
    const lot = assets.objects.find((o) => o.typeId === ids.lotTypeId && o.label === '2405P');
    expect(lot?.values['Product UDI-DI']).toBe('09520000123468');
  });

  it('says plainly when the site has no Assets workspace, and which step failed', async () => {
    const none = fakeJira(() => okReply({ values: [] }));
    await expect(installAssets(none.as('user'), CORVANE_DEVICES)).rejects.toThrow(
      'This site has no Jira Assets workspace.',
    );
    const assets = new FakeAssets();
    const refusing = fakeJira((call) =>
      call.path === `${WS}/objectschema/create`
        ? { status: 403, body: { errorMessages: ['No permission.'] } }
        : assets.answer(call),
    );
    await expect(installAssets(refusing.as('user'), CORVANE_DEVICES)).rejects.toThrow(
      'Jira Assets refused to create the schema (HTTP 403). No permission.',
    );
  });
});
