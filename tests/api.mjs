import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const { SUPABASE_URL: base, SUPABASE_PUBLISHABLE_KEY: key, TEST_A_EMAIL, TEST_A_PASSWORD,
  TEST_B_EMAIL, TEST_B_PASSWORD } = process.env;
if (![base, key, TEST_A_EMAIL, TEST_A_PASSWORD, TEST_B_EMAIL, TEST_B_PASSWORD].every(Boolean)) {
  throw new Error("Configure as variáveis da seção Validação da API no README.");
}
const pointA = "10000000-0000-4000-8000-000000000001";
const pointB = "10000000-0000-4000-8000-000000000002";

async function call(path, { token, method = "GET", body } = {}) {
  const response = await fetch(new URL(path, base), {
    method, headers: {
      apikey: key, ...(token ? { Authorization: "Bearer " + token } : {}),
      "Content-Type": "application/json", Prefer: "return=representation",
    }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.text();
  return { status: response.status, data: payload ? JSON.parse(payload) : null };
}

async function login(email, password) {
  const result = await call("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password } });
  assert.equal(result.status, 200);
  return result.data;
}

const [a, b] = await Promise.all([login(TEST_A_EMAIL, TEST_A_PASSWORD), login(TEST_B_EMAIL, TEST_B_PASSWORD)]);
const token = a.access_token;
const pointBItems = "/rest/v1/electronics?point_id=eq." + pointB;
const ownPointB = await call(pointBItems, { token: b.access_token });
assert.equal(ownPointB.status, 200);
assert.ok(ownPointB.data.length > 0, "O ponto B precisa conter os dados fictícios.");
const hidden = await call(pointBItems, { token });
assert.equal(hidden.status, 200);
assert.deepEqual(hidden.data, []);
const hiddenUpdate = await call(pointBItems, { token, method: "PATCH", body: { description: "Teste bloqueado" } });
assert.equal(hiddenUpdate.status, 200);
assert.deepEqual(hiddenUpdate.data, []);
assert.deepEqual((await call(pointBItems, { token: b.access_token })).data, ownPointB.data);
const fields = { type: "celular", description: "Teste fictício " + randomUUID(), received_on: "2026-12-02", weight_kg: 0.17 };
const deniedInsert = await call("/rest/v1/electronics", { token, method: "POST", body: { ...fields, point_id: pointB } });
assert.equal(deniedInsert.status, 403);
const escalation = await call("/rest/v1/profiles?id=eq." + a.user.id, {
  token, method: "PATCH", body: { role: "admin" },
});
assert.equal(escalation.status, 403);

async function impact() {
  const result = await call("/rest/v1/rpc/impact", { token });
  assert.equal(result.status, 200);
  return result.data[0];
}
const before = await impact();
const created = await call("/rest/v1/electronics", { token, method: "POST", body: { ...fields, point_id: pointA } });
assert.equal(created.status, 201, JSON.stringify(created.data));
const itemPath = "/rest/v1/electronics?id=eq." + created.data[0].id;
const transition = (status) => call(itemPath, { token, method: "PATCH", body: { status } });
assert.equal((await transition("doado")).status, 400);
for (const status of ["triagem", "recuperado", "doado"]) {
  const result = await transition(status);
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(result.data[0].status, status);
}
const after = await impact();
for (const metric of ["received", "recovered", "donated"]) {
  assert.equal(Number(after[metric]), Number(before[metric]) + 1);
}
assert.equal(Number(after.recycled_kg), Number(before.recycled_kg));
console.log("Isolamento pela API, bloqueio de elevação de perfil e fluxo da coleta à doação verificados.");
