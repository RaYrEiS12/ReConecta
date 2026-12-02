import { supabaseUrl, supabasePublishableKey } from "./config.js";

const byId = (id) => document.getElementById(id);
const notice = (message) => { byId("notice").textContent = message; };
const show = (id, visible) => { byId(id).hidden = !visible; };
const labels = {
  type: { celular: "Celular", computador: "Computador", acessorio: "Acessório", outro: "Outro" },
  status: { recebido: "Recebido", triagem: "Em triagem", recuperado: "Recuperado",
    doado: "Doado", vendido: "Vendido", reciclagem: "Encaminhado para reciclagem" },
};
const transitions = {
  recebido: ["triagem"], triagem: ["recuperado", "reciclagem"],
  recuperado: ["doado", "vendido", "reciclagem"], doado: [], vendido: [], reciclagem: [],
};
const itemForm = byId("item-form");
const filters = byId("filters");
const editor = byId("editor");
const pageSize = 25;
const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
let api;
let session;
let setupPassword = ["invite", "recovery"].includes(new URLSearchParams(location.hash.slice(1)).get("type"));
let points = [];
let currentItem;
let page = 0;
let listRequest = 0;
let viewRequest = 0;

function options(select, entries, emptyLabel) {
  select.replaceChildren();
  if (emptyLabel) select.add(new Option(emptyLabel, ""));
  entries.forEach(([value, label]) => select.add(new Option(label, value)));
}

function data(result) {
  if (result.error) throw result.error;
  return result.data;
}

function form(id, action, error = (message) => notice(message)) {
  byId(id).addEventListener("submit", async (event) => {
    event.preventDefault();
    const element = event.currentTarget;
    if (element.dataset.busy) return;
    element.dataset.busy = "true";
    const buttons = [...element.querySelectorAll("button")];
    buttons.forEach((button) => { button.disabled = true; });
    error("");
    try {
      await action(Object.fromEntries(new FormData(element)), event.submitter);
    } catch (failure) {
      error(failure.message || "Não foi possível concluir a operação.");
    } finally {
      delete element.dataset.busy;
      buttons.forEach((button) => { button.disabled = false; });
    }
  });
}

function openEditor(item) {
  currentItem = item;
  itemForm.reset();
  byId("editor-error").textContent = "";
  byId("editor-title").textContent = item ? "Atualizar item " + item.id : "Registrar item";
  if (item) {
    for (const key of ["type", "description", "received_on", "point_id", "weight_kg"]) {
      itemForm.elements[key].value = item[key] ?? "";
    }
  } else {
    const today = new Date();
    today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
    itemForm.elements.received_on.value = today.toISOString().slice(0, 10);
  }
  itemForm.elements.point_id.disabled = Boolean(item);
  show("status-label", Boolean(item));
  options(itemForm.elements.status, item ? [item.status, ...transitions[item.status]]
    .map((status) => [status, labels.status[status]]) : []);
  editor.showModal();
}

function renderRow(item) {
  const row = document.createElement("tr");
  row.setAttribute("role", "row");
  const values = [item.id, labels.type[item.type] + " · " + item.description,
    item.collection_points?.name ?? "—", item.received_on.split("-").reverse().join("/"),
    item.weight_kg === null ? "—" : number.format(item.weight_kg) + " kg", labels.status[item.status]];
  const headings = ["Código", "Eletrônico", "Ponto", "Recebido em", "Peso", "Status"];
  values.forEach((value, index) => {
    const cell = row.insertCell();
    cell.setAttribute("role", "cell");
    cell.dataset.label = headings[index];
    cell.textContent = value;
  });
  const button = document.createElement("button");
  button.textContent = "Editar";
  button.type = "button";
  button.setAttribute("aria-label", "Editar item " + item.id);
  button.addEventListener("click", () => openEditor(item));
  const action = row.insertCell();
  action.setAttribute("role", "cell");
  action.append(button);
  return row;
}

async function listItems() {
  const request = ++listRequest;
  const offset = page * pageSize;
  let query = api.from("electronics").select("*, collection_points(name)", { count: "exact" });
  for (const key of ["type", "status"]) {
    const value = filters.elements[key].value;
    if (value) query = query.eq(key, value);
  }
  const result = await query.order("id", { ascending: false }).range(offset, offset + pageSize - 1);
  if (request !== listRequest) return;
  const rows = data(result);
  byId("items").replaceChildren(...rows.map(renderRow));
  if (!rows.length) {
    const row = byId("items").insertRow();
    row.setAttribute("role", "row");
    const cell = row.insertCell();
    cell.setAttribute("role", "cell");
    cell.colSpan = 7;
    cell.textContent = "Nenhum item para os filtros selecionados.";
  }
  byId("page").textContent = "Página " + (page + 1);
  byId("previous").disabled = page === 0;
  byId("next").disabled = offset + pageSize >= result.count;
}

async function refresh() {
  const request = viewRequest;
  const result = await api.rpc("impact").single();
  if (request !== viewRequest) return;
  const impact = data(result);
  for (const id of ["received", "recovered", "donated", "recycled_kg"]) {
    byId(id).textContent = number.format(impact[id]) + (id === "recycled_kg" ? " kg" : "");
  }
  await listItems();
}

async function loadTeam() {
  const [usersResult, linksResult] = await Promise.all([
    api.from("profiles").select("id,email").eq("role", "colaborador").order("email").limit(1000),
    api.from("point_memberships").select("user_id,point_id").limit(1000),
  ]);
  const users = data(usersResult);
  options(byId("members"), users.map((user) => [user.id, user.email]), "Selecione");
  const names = new Map(users.map((user) => [user.id, user.email]));
  const pointNames = new Map(points.map((point) => [point.id, point.name]));
  byId("memberships").replaceChildren(...data(linksResult).filter((link) => names.has(link.user_id)).map((link) => {
    const item = document.createElement("li");
    item.textContent = names.get(link.user_id) + " · " + pointNames.get(link.point_id);
    return item;
  }));
}

async function loadDashboard(request) {
  const [profileResult, pointsResult] = await Promise.all([
    api.from("profiles").select("role,email").eq("id", session.user.id).single(),
    api.from("collection_points").select("id,name").order("name"),
  ]);
  if (request !== viewRequest) return;
  const profile = data(profileResult);
  points = data(pointsResult);
  const entries = points.map((point) => [point.id, point.name]);
  document.querySelectorAll(".points").forEach((select) => options(select, entries, "Selecione"));
  options(byId("point-edit"), entries, "Cadastrar ponto");
  byId("point-form").elements.name.value = "";
  byId("identity").textContent = profile.email + (points.length ? "" : " · Nenhum ponto de coleta disponível");
  byId("new-item").disabled = !points.length;
  const isAdmin = profile.role === "admin";
  show("team", isAdmin);
  if (isAdmin) await loadTeam();
  if (request !== viewRequest) return;
  await refresh();
  if (request === viewRequest) show("dashboard", true);
}

async function render() {
  const request = ++viewRequest;
  ++listRequest;
  show("login", !session);
  show("logout", Boolean(session));
  show("password", Boolean(session && setupPassword));
  show("dashboard", false);
  if (session && !setupPassword) await loadDashboard(request);
}

byId("show-reset").addEventListener("click", () => {
  const reset = byId("reset-form").hidden;
  show("reset-form", reset);
  show("login-form", !reset);
  byId("show-reset").textContent = reset ? "Voltar para o login" : "Esqueci minha senha";
});
byId("new-item").addEventListener("click", () => openEditor(null));
byId("close-editor").addEventListener("click", () => editor.close());
byId("point-edit").addEventListener("change", (event) => {
  byId("point-form").elements.name.value = points.find((point) => point.id === event.target.value)?.name ?? "";
});
byId("logout").addEventListener("click", async () => {
  try {
    data(await api.auth.signOut());
    if (editor.open) editor.close();
    setupPassword = false;
    notice("Sessão encerrada.");
  } catch (error) { notice(error.message); }
});
for (const [id, change] of [["previous", -1], ["next", 1]]) {
  byId(id).addEventListener("click", () => {
    page += change;
    listItems().catch((error) => notice(error.message));
  });
}

options(filters.elements.type, Object.entries(labels.type), "Todos");
options(filters.elements.status, Object.entries(labels.status), "Todos");
options(itemForm.elements.type, Object.entries(labels.type));

form("login-form", async (values) => {
  setupPassword = false;
  data(await api.auth.signInWithPassword(values));
  byId("login-form").reset();
});
form("reset-form", async ({ email }) => {
  data(await api.auth.resetPasswordForEmail(email, { redirectTo: new URL("./painel.html", location.href).href }));
  notice("Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.");
});
form("password-form", async (values) => {
  data(await api.auth.updateUser(values));
  setupPassword = false;
  byId("password-form").reset();
  await render();
  notice("Senha atualizada.");
});
form("filters", async () => {
  page = 0;
  await listItems();
});
form("item-form", async (values) => {
  const fields = {
    type: values.type, description: values.description.trim(), received_on: values.received_on,
    weight_kg: values.weight_kg === "" ? null : Number(values.weight_kg),
  };
  if (currentItem) {
    data(await api.from("electronics").update({ ...fields, status: values.status })
      .eq("id", currentItem.id).eq("status", currentItem.status).select("id").single());
  } else {
    data(await api.from("electronics").insert({ ...fields, point_id: values.point_id }));
  }
  editor.close();
  notice("Item salvo.");
  page = 0;
  try { await refresh(); }
  catch (error) { notice("Item salvo. Falha ao atualizar a tela: " + error.message); }
}, (message) => { byId("editor-error").textContent = message; });
form("point-form", async ({ id, name }) => {
  const table = api.from("collection_points");
  data(await (id ? table.update({ name: name.trim() }).eq("id", id) : table.insert({ name: name.trim() })));
  await loadDashboard(viewRequest);
  notice("Ponto salvo.");
});
form("membership-form", async (link, button) => {
  const table = api.from("point_memberships");
  data(await (button?.value === "revoke" ? table.delete().match(link) : table.upsert(link)));
  await loadTeam();
  notice("Vínculos atualizados.");
});
form("invite-form", async (values) => {
  const result = await api.functions.invoke("invite-collaborator", { body: values });
  if (result.error) {
    const body = await result.error.context?.json?.().catch(() => null);
    throw new Error(body?.error ?? result.error.message);
  }
  byId("invite-form").reset();
  notice(result.data.message);
  await loadTeam();
});

async function start() {
  if (!supabaseUrl || !supabasePublishableKey.startsWith("sb_publishable_")) {
    byId("login-form").querySelector("button").disabled = true;
    byId("show-reset").disabled = true;
    notice("Configure a URL e a chave publicável do Supabase em assets/config.js para acessar o painel.");
    return;
  }
  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2.93.3");
  api = createClient(supabaseUrl, supabasePublishableKey);
  api.auth.onAuthStateChange((event, nextSession) => {
    const changedUser = session?.user.id !== nextSession?.user.id;
    session = nextSession;
    if (event === "PASSWORD_RECOVERY") setupPassword = true;
    if (changedUser || ["INITIAL_SESSION", "PASSWORD_RECOVERY", "SIGNED_OUT"].includes(event)) {
      page = 0;
      setTimeout(() => render().catch((error) => notice(error.message)), 0);
    }
  });
}
start().catch((error) => notice("Não foi possível iniciar o painel: " + error.message));
