/* ============================================================
   طلباتك — طبقة البيانات الحقيقية (Supabase)
   كل الأسعار بالقرش (1 جنيه = 100 قرش) وتُحسب على الخادم
   ============================================================ */
const SUPABASE_URL = "https://vkwkrmvnfskxltvidrut.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_1dX0n6lu31ti9bbglclZmw_9M0kAQ_7";

const db = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" }
});

const ORDER_FLOW = [
  { key: "created", label: "تم الإنشاء" },
  { key: "awaiting_store", label: "بانتظار المحل" },
  { key: "preparing", label: "جاري التجهيز" },
  { key: "awaiting_driver", label: "بانتظار مكنة" },
  { key: "out_for_delivery", label: "قيد التوصيل" },
  { key: "delivered", label: "تم التسليم" }
];
const STATUS_LABEL = Object.assign(
  Object.fromEntries(ORDER_FLOW.map(s => [s.key, s.label])),
  { cancelled: "ملغي" }
);
const ROLE_LABEL = { customer: "عميل", merchant: "صاحب محل", driver: "صاحب مكنة", admin: "إدارة" };
const VEHICLES = ["موتوسيكل", "تروسكيل / نقل", "سيارة خاصة"];

const NAV_ITEMS = [
  { id: "home", label: "الرئيسية", group: "التسوق" },
  { id: "stores", label: "المحلات", group: "التسوق" },
  { id: "products", label: "المنتجات", group: "التسوق" },
  { id: "favorites", label: "المفضلة والعروض", group: "التسوق" },
  { id: "cart", label: "السلة", group: "التسوق" },
  { id: "addresses", label: "العناوين", group: "التسوق" },
  { id: "orders", label: "الطلبات", group: "التسوق" },
  { id: "store-reg", label: "تسجيل محل", group: "الشركاء" },
  { id: "merchant", label: "واجهة صاحب المحل", group: "الشركاء" },
  { id: "driver-reg", label: "تسجيل مكنة", group: "الشركاء" },
  { id: "driver-portal", label: "واجهة السائق", group: "الشركاء" },
  { id: "auth", label: "دخول / حساب جديد", group: "الحساب" },
  { id: "account", label: "الحساب والملف الشخصي", group: "الحساب" },
  { id: "admin", label: "لوحة الإدارة", group: "الإدارة والدعم" },
  { id: "support", label: "الإشعارات والشكاوى", group: "الإدارة والدعم" },
  { id: "about", label: "من نحن", group: "المعلومات والدعم" },
  { id: "privacy", label: "سياسة الخصوصية", group: "المعلومات والدعم" },
  { id: "terms", label: "الشروط والأحكام", group: "المعلومات والدعم" }
];

let session = null;
let me = null;
let myStore = null;
let myDriver = null;
let stores = [];
let products = [];
let orders = [];
let complaints = [];
let payments = [];
let auditLog = [];
let notifications = [];
let favorites = JSON.parse(localStorage.getItem("talabatk_favorites") || "[]");
let cart = JSON.parse(localStorage.getItem("talabatk_cart") || "[]");
let coupon = JSON.parse(localStorage.getItem("talabatk_coupon") || "null");
let address = JSON.parse(localStorage.getItem("talabatk_address") || '{"area":"","line":""}');
let activeView = "home";
let authMode = "signin";
let realtimeChannel = null;
let booted = false;
let lastFormUser = null;

/* ---------- أدوات ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = p => {
  const v = (Number(p) || 0) / 100;
  return (Number.isInteger(v) ? v.toString() : v.toFixed(2)) + " ج.م";
};
const netPrice = p => Math.round(p.price_piasters * (100 - (p.discount_percent || 0)) / 100);

function notify(msg, type = "ok") {
  const t = $("toast");
  t.textContent = msg;
  t.className = "toast " + type;
  t.style.display = "block";
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => { t.style.display = "none"; }, 3200);
}

function runLoading(cb) {
  const bar = $("loadingBar");
  bar.style.width = "75%";
  setTimeout(() => { cb(); bar.style.width = "100%"; setTimeout(() => { bar.style.width = "0%"; }, 220); }, 120);
}

function openView(id) {
  runLoading(() => {
    activeView = id;
    document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
    const el = $("v-" + id);
    if (el) el.classList.add("active");
    buildNav();
    window.scrollTo(0, 0);
  });
}

function toggleDrawer(open) {
  $("drawer").classList.toggle("open", open);
  $("drawerBackdrop").style.display = open ? "block" : "none";
}

function emptyState(title, desc, btnLabel, viewId) {
  return `<div class="empty-box"><strong>${esc(title)}</strong><p class="muted">${esc(desc)}</p>${
    btnLabel ? `<button class="btn sm" style="margin-top:10px;" onclick="openView('${viewId}')">${esc(btnLabel)}</button>` : ""
  }</div>`;
}

function svgThumb(size) {
  const color = size === "big" ? "#222222" : "#f55905";
  return `<svg width="42" height="42" viewBox="0 0 24 24" fill="none"><rect x="3" y="5" width="18" height="14" rx="3" stroke="${color}" stroke-width="2.2"/><path d="M3 10h18" stroke="${color}" stroke-width="2"/></svg>`;
}

function thumbHTML(p, cls = "prod-thumb") {
  if (p && p.image_url) return `<div class="${cls}" style="overflow:hidden;"><img src="${esc(p.image_url)}" alt="" style="width:100%;height:100%;object-fit:cover;"></div>`;
  return `<div class="${cls}">${svgThumb(p && p.size === "big" ? "big" : "small")}</div>`;
}

/* ---------- الحالة ---------- */
function saveCart() {
  localStorage.setItem("talabatk_cart", JSON.stringify(cart));
  localStorage.setItem("talabatk_coupon", JSON.stringify(coupon));
}

function buildNav() {
  const strip = $("navStrip");
  const drawer = $("drawerList");
  strip.innerHTML = ""; drawer.innerHTML = "";
  const groups = [...new Set(NAV_ITEMS.map(n => n.group))];
  groups.forEach(g => {
    const gt = document.createElement("div");
    gt.className = "drawer-group"; gt.textContent = g; drawer.appendChild(gt);
    NAV_ITEMS.filter(n => n.group === g).forEach(n => {
      const pill = document.createElement("button");
      pill.className = "nav-pill" + (n.id === activeView ? " active" : "");
      pill.textContent = n.label;
      pill.onclick = () => openView(n.id);
      strip.appendChild(pill);
      const item = document.createElement("button");
      item.className = "drawer-item" + (n.id === activeView ? " active" : "");
      item.textContent = n.label;
      item.onclick = () => { openView(n.id); toggleDrawer(false); };
      drawer.appendChild(item);
    });
  });
  const chip = $("authChip");
  if (chip) {
    if (me) {
      chip.textContent = (me.full_name || "حسابي") + " · " + (ROLE_LABEL[me.role] || me.role);
      chip.onclick = () => openView("account");
    } else {
      chip.textContent = "دخول / حساب جديد";
      chip.onclick = () => openView("auth");
    }
  }
}

/* ---------- المصادقة ---------- */
function setAuthMode(mode) {
  authMode = mode;
  $("tabSignin").classList.toggle("active", mode === "signin");
  $("tabSignup").classList.toggle("active", mode === "signup");
  $("signupFields").style.display = mode === "signup" ? "block" : "none";
  $("authSubmit").textContent = mode === "signup" ? "إنشاء الحساب" : "دخول";
  $("authTitle").textContent = mode === "signup" ? "إنشاء حساب جديد" : "تسجيل الدخول";
  $("authHint").textContent = mode === "signup"
    ? "اختر نوع حسابك من البداية: عميل، صاحب محل، أو صاحب مكنة. الدور يُسجَّل على الخادم ولا يمكن تغييره من المتصفح."
    : "سجّل الدخول بحسابك للطلب أو إدارة محلك أو توصيل الطلبات.";
}

async function submitAuth() {
  const email = ($("authEmail").value || "").trim();
  const pass = $("authPass").value || "";
  if (!email || !pass) return notify("أدخل البريد وكلمة المرور", "err");
  if (pass.length < 6) return notify("كلمة المرور 6 أحرف على الأقل", "err");
  if (authMode === "signup") {
    const name = ($("authName").value || "").trim();
    const phone = ($("authPhone").value || "").trim();
    const role = $("authRole").value;
    if (!name) return notify("اكتب اسمك", "err");
    const { data, error } = await db.auth.signUp({
      email, password: pass,
      options: { data: { full_name: name, phone: phone, role: role } }
    });
    if (error) {
      const m = /database error saving new user|rate limit/i.test(error.message || "")
        ? "تم بلوغ حد إنشاء الحسابات مؤقتاً (10 حسابات كل 10 دقائق). جرّب بعد دقائق قليلة."
        : error.message;
      return notify(m, "err");
    }
    if (!data.session) return notify("تم إنشاء الحساب، راجع بريدك لتأكيد الحساب ثم سجّل الدخول", "ok");
    notify("تم إنشاء الحساب وتسجيل الدخول", "ok");
    await afterAuth();
    openView(role === "merchant" ? "merchant" : role === "driver" ? "driver-portal" : "home");
  } else {
    const { error } = await db.auth.signInWithPassword({ email, password: pass });
    if (error) return notify("تعذر الدخول: " + error.message, "err");
    notify("تم تسجيل الدخول", "ok");
    await afterAuth();
    openView("home");
  }
}

async function sendReset() {
  const email = ($("authEmail").value || "").trim();
  if (!email) return notify("اكتب بريدك أولاً لإرسال رابط الاستعادة", "err");
  const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  if (error) return notify(error.message, "err");
  notify("تم إرسال رابط استعادة كلمة المرور إلى بريدك", "ok");
}

async function saveNewPassword() {
  const p = $("newPass").value || "";
  if (p.length < 6) return notify("كلمة المرور 6 أحرف على الأقل", "err");
  const { error } = await db.auth.updateUser({ password: p });
  if (error) return notify(error.message, "err");
  notify("تم تحديث كلمة المرور، يمكنك الدخول الآن", "ok");
  $("recoveryCard").style.display = "none";
  openView("home");
}

async function signOut() {
  await db.auth.signOut();
  session = null; me = null; myStore = null; myDriver = null;
  orders = []; complaints = []; notifications = [];
  notify("تم تسجيل الخروج", "ok");
  renderAll();
  openView("home");
}

async function afterAuth() {
  const { data } = await db.auth.getSession();
  session = data.session;
  if (!session) { me = null; return; }
  const { data: prof, error } = await db.from("profiles").select("id,full_name,phone,role").eq("id", session.user.id).maybeSingle();
  if (error) notify("تعذر تحميل الملف: " + error.message, "err");
  me = prof || { id: session.user.id, full_name: session.user.email, role: "customer" };
  await loadMine();
  subscribeRealtime();
  renderAll();
}

/* ---------- تحميل البيانات ---------- */
async function loadPublic() {
  const [{ data: st }, { data: pr }] = await Promise.all([
    db.from("stores").select("id,name,category,area,phone,image_url,is_active").order("created_at", { ascending: false }),
    db.from("products").select("id,store_id,name,category,size,price_piasters,discount_percent,stock,image_url,spec,is_active,deleted_at").order("created_at", { ascending: false })
  ]);
  stores = st || [];
  products = pr || [];
}

async function loadMine() {
  orders = []; complaints = []; myStore = null; myDriver = null;
  if (!me) return;
  if (me.role === "merchant" || me.role === "admin") {
    const { data } = await db.from("stores").select("*").eq("owner_id", me.id).maybeSingle();
    myStore = data || null;
  }
  if (me.role === "driver") {
    const { data } = await db.from("drivers").select("*").eq("user_id", me.id).maybeSingle();
    myDriver = data || null;
  }
  const { data: ords, error: oerr } = await db.from("orders")
    .select("id,order_number,status,subtotal_piasters,discount_piasters,coupon_code,coupon_discount_piasters,delivery_fee_piasters,total_piasters,customer_name,customer_phone,address_area,address_line,vehicle_type,created_at,confirmed_at,delivered_at,cancelled_at,cancel_reason,customer_id,store_id,driver_id, stores!orders_store_id_fkey(name), order_items(id,name_snapshot,unit_price_piasters,discount_percent,quantity,line_total_piasters)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (oerr) notify("تعذر تحميل الطلبات: " + oerr.message, "err");
  orders = ords || [];
  const { data: pays } = await db.from("payments")
    .select("id,order_id,store_id,method,status,amount_piasters,subtotal_piasters,merchant_discount_piasters,coupon_funded_piasters,goods_piasters,delivery_fee_piasters,driver_share_piasters,commission_rate,commission_piasters,merchant_net_piasters,platform_net_piasters,recorded_at,collected_at")
    .order("recorded_at", { ascending: false }).limit(200);
  payments = pays || [];
  if (me.role === "admin") {
    const { data: al } = await db.from("audit_log")
      .select("id,entity,entity_id,action,from_value,to_value,actor_role,details,created_at")
      .order("created_at", { ascending: false }).limit(100);
    auditLog = al || [];
  } else { auditLog = []; }
  const { data: cmps } = await db.from("complaints")
    .select("id,order_id,author_id,store_id,type,body,status,admin_reply,created_at, stores(name)")
    .order("created_at", { ascending: false }).limit(50);
  complaints = cmps || [];
}

/* ---------- Realtime ---------- */
function subscribeRealtime() {
  if (realtimeChannel) { db.removeChannel(realtimeChannel); realtimeChannel = null; }
  if (!me) return;
  realtimeChannel = db.channel("orders-live")
    .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, async payload => {
      const row = payload.new || payload.old || {};
      const isMine = me.role === "merchant" && myStore && row.store_id === myStore.id;
      await loadMine();
      await loadPublic();
      renderAll();
      if (payload.eventType === "INSERT" && isMine) {
        notify("طلب جديد وصل محلك: " + (row.order_number || ""), "ok");
        notifications.unshift({ text: "طلب جديد " + (row.order_number || ""), time: "الآن" });
        renderNotifications();
      } else if (payload.eventType === "UPDATE" && row.customer_id === me.id) {
        notify("تحديث حالة الطلب: " + (STATUS_LABEL[row.status] || row.status), "ok");
      } else if (payload.eventType === "UPDATE" && row.driver_id === me.id) {
        notify("تحديث حالة الطلب: " + (STATUS_LABEL[row.status] || row.status), "ok");
      }
    })
    .subscribe();
}

/* ---------- العرض ---------- */
function visibleProducts() {
  return products.filter(p => p.is_active && !p.deleted_at);
}

function productRowHTML(p, opts = {}) {
  const st = stores.find(s => s.id === p.store_id);
  const fav = favorites.includes(p.id);
  const off = p.discount_percent > 0;
  return `
    <div class="prod-row">
      <div class="prod-left">
        ${thumbHTML(p)}
        <div>
          <span class="badge ${p.size === "big" ? "big" : "small"}">${p.size === "big" ? "كبير" : "صغير"}</span>
          ${off ? `<span class="badge small">خصم ${p.discount_percent}%</span>` : ""}
          ${p.stock === 0 ? '<span class="badge soft">غير متوفر</span>' : ""}
          <strong>${esc(p.name)}</strong>
          <div class="muted">${esc(st ? st.name : "محل")} • المخزون: ${p.stock} • ${esc(p.spec || "")}</div>
        </div>
      </div>
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
        <strong>${money(netPrice(p))}</strong>
        ${off ? `<span class="muted" style="text-decoration:line-through;">${money(p.price_piasters)}</span>` : ""}
        <button class="btn ghost sm" onclick="openProductDetail('${p.id}')">التفاصيل</button>
        <button class="btn ghost sm" onclick="toggleFav('${p.id}')">${fav ? "★" : "☆"}</button>
        ${opts.restock ? `<button class="btn ghost sm" onclick="restock('${p.id}')">＋ مخزون</button>` : ""}
        ${opts.noAdd ? "" : `<button class="btn sm" onclick="addToCart('${p.id}')">+ أضف</button>`}
      </div>
    </div>`;
}

function statusBadge(status) {
  const cls = status === "cancelled" ? "soft" : status === "delivered" ? "small" : "big";
  return `<span class="badge ${cls}">${esc(STATUS_LABEL[status] || status)}</span>`;
}

function orderCardHTML(o, mode) {
  const items = (o.order_items || []).map(i =>
    `<div class="muted">• ${esc(i.name_snapshot)} × ${i.quantity} — ${money(i.line_total_piasters)}</div>`
  ).join("");
  const stName = o.stores ? o.stores.name : "";
  const actions = [];
  if (mode === "customer") {
    if (["created", "awaiting_store"].includes(o.status))
      actions.push(`<button class="btn err sm" onclick="changeStatus('${o.id}','cancelled')">إلغاء الطلب</button>`);
    actions.push(`<button class="btn ghost sm" onclick="reorder('${o.id}')">إعادة طلب</button>`);
  }
  if (mode === "merchant") {
    if (["created", "awaiting_store"].includes(o.status))
      actions.push(`<button class="btn sm" onclick="changeStatus('${o.id}','preparing')">تأكيد وقبول الطلب</button>`);
    if (o.status === "preparing")
      actions.push(`<button class="btn sm" onclick="changeStatus('${o.id}','awaiting_driver')">جاهز — أرسل لمكنة</button>`);
    if (["created", "awaiting_store", "preparing"].includes(o.status))
      actions.push(`<button class="btn err sm" onclick="changeStatus('${o.id}','cancelled')">إلغاء</button>`);
  }
  if (mode === "driver") {
    if (o.status === "awaiting_driver")
      actions.push(`<button class="btn wa sm" onclick="changeStatus('${o.id}','out_for_delivery')">قبول وتوصيل</button>`);
    if (o.status === "out_for_delivery" && o.driver_id === (me && me.id))
      actions.push(`<button class="btn sm" onclick="changeStatus('${o.id}','delivered')">تم التسليم</button>`);
  }
  if (mode === "admin") {
    actions.push(`<button class="btn ghost sm" onclick="changeStatus('${o.id}','cancelled')">إلغاء</button>`);
  }
  return `<div class="prod-row">
    <div style="flex:1;min-width:240px;">
      <strong>${esc(o.order_number)}</strong> ${statusBadge(o.status)}
      <div class="muted">${esc(stName)} • ${new Date(o.created_at).toLocaleString("ar-EG")}</div>
      <div class="muted">${esc(o.customer_name || "")} • ${esc(o.customer_phone || "")} • ${esc(o.address_area || "")} ${esc(o.address_line || "")}</div>
      <div class="muted">وسيلة التوصيل: ${esc(o.vehicle_type || "-")} • الدفع: عند التسليم (كاش)</div>
      <div style="margin-top:6px;">${items}</div>
      ${(function(){ if(mode!=="driver") return ""; const pay=payments.find(p=>p.order_id===o.id); return pay?`<div class="muted" style="font-weight:800;">أجر التوصيل لك: ${money(pay.driver_share_piasters)} • إجمالي التوصيل المدفوع: ${money(pay.delivery_fee_piasters)}</div>`:""; })()}
      <div class="muted" style="font-weight:800;">المنتجات ${money(o.subtotal_piasters)} • خصم المنتجات ${money(o.discount_piasters)}${o.coupon_code ? ` • كوبون ${esc(o.coupon_code)} (${money(o.coupon_discount_piasters)})` : ""} • التوصيل ${money(o.delivery_fee_piasters)} • <strong>الإجمالي ${money(o.total_piasters)}</strong></div>
    </div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">${actions.join("")}</div>
  </div>`;
}

function renderNotifications() {
  const el = $("notificationsList");
  if (!el) return;
  el.innerHTML = notifications.map(n => `<div class="prod-row"><div>${esc(n.text)}</div><span class="muted">${esc(n.time)}</span></div>`).join("")
    || emptyState("لا توجد إشعارات", "ستظهر هنا تحديثات طلباتك.", "", "");
}

function renderAll() {
  const cartCount = cart.reduce((s, i) => s + i.qty, 0);
  const inlineCart = $("cartCountInline");
  if (inlineCart) inlineCart.textContent = cartCount;

  const q = ($("searchInput")?.value || "").trim().toLowerCase();
  const storesFiltered = stores.filter(s => !q || (s.name || "").toLowerCase().includes(q) || (s.category || "").toLowerCase().includes(q));
  const prodsFiltered = visibleProducts().filter(p => !q || (p.name || "").toLowerCase().includes(q) || (p.category || "").toLowerCase().includes(q));

  const storeCards = storesFiltered.map(s => `
    <div class="store-card" onclick="openStoreDetail('${s.id}')">
      <div class="thumb">${s.image_url ? `<img src="${esc(s.image_url)}" alt="" style="width:100%;height:100%;object-fit:cover;">` : svgThumb("small")}</div>
      <div style="padding:12px;">
        <strong>${esc(s.name)}</strong>
        <div class="muted">${esc(s.category || "محل")} • ${esc(s.area || "غير محدد")}</div>
      </div>
    </div>`).join("");

  if ($("homeStoresGrid")) $("homeStoresGrid").innerHTML = storeCards || emptyState("لا توجد محلات بعد", "سجّل حساب صاحب محل وأضف منتجاتك ليظهر محلك هنا.", "تسجيل محل", "store-reg");
  if ($("allStoresGrid")) $("allStoresGrid").innerHTML = storeCards || emptyState("لا توجد محلات بعد", "أول محل يسجل سيظهر هنا فوراً.", "تسجيل محل", "store-reg");

  const prodHtml = prodsFiltered.map(p => productRowHTML(p)).join("");
  if ($("homeProductsList")) $("homeProductsList").innerHTML = prodHtml || emptyState("لا توجد منتجات بعد", "أضف منتجاتك من واجهة صاحب المحل.", "واجهة صاحب المحل", "merchant");
  if ($("allProductsList")) $("allProductsList").innerHTML = prodHtml || emptyState("لا توجد منتجات بعد", "القائمة فارغة حالياً.", "واجهة صاحب المحل", "merchant");

  if ($("favoritesList")) {
    const favs = visibleProducts().filter(p => favorites.includes(p.id));
    $("favoritesList").innerHTML = favs.map(p => productRowHTML(p)).join("") || emptyState("المفضلة فارغة", "اضغط على ☆ بجانب أي منتج لحفظه هنا.", "تصفح المنتجات", "products");
  }

  renderCart();

  if ($("mStoreSel")) {
    const mine = stores.filter(s => me && s.owner_id === me.id);
    $("mStoreSel").innerHTML = (mine.length ? mine : (myStore ? [myStore] : [])).map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("")
      || `<option value="">لا يوجد محل بعد</option>`;
  }
  if ($("merchantProductsList")) {
    const mineIds = new Set((myStore ? [myStore.id] : []));
    const mineProds = visibleProducts().filter(p => mineIds.has(p.store_id));
    $("merchantProductsList").innerHTML = mineProds.map(p => productRowHTML(p, { noAdd: true, restock: true })).join("")
      || emptyState(me ? "لا توجد منتجات في محلك" : "سجّل الدخول كصاحب محل", me ? "أضف أول منتج من النموذج أعلاه." : "سجّل الدخول أو أنشئ حساب صاحب محل.", me ? "" : "تسجيل محل", me ? "store-reg" : "auth");
  }
  if ($("merchantPaymentsList")) {
    const minePays = payments.filter(p => myStore && p.store_id === myStore.id);
    const collected = minePays.filter(p => p.status === "collected");
    const totalNet = collected.reduce((a, p) => a + p.merchant_net_piasters, 0);
    const totalComm = collected.reduce((a, p) => a + p.commission_piasters, 0);
    const payLabel = { pending: "عند التسليم", collected: "محصّل", void: "ملغي" };
    const rows = minePays.map(p => {
      const o = orders.find(x => x.id === p.order_id);
      return `<div class="prod-row">
        <div><strong>${esc(o ? o.order_number : p.order_id.slice(0, 8))}</strong> <span class="badge soft">${payLabel[p.status] || p.status}</span>
        <div class="muted">قيمة المنتجات ${money(p.subtotal_piasters)} • خصمك ${money(p.merchant_discount_piasters)} • صافي مبيعاتك ${money(p.goods_piasters)} • عمولة المنصة ${money(p.commission_piasters)} (${(Number(p.commission_rate) * 100).toFixed(0)}%)${p.coupon_funded_piasters > 0 ? ` • كوبون ${money(p.coupon_funded_piasters)} على حساب المنصة (مش منك)` : ""} • التوصيل ${money(p.delivery_fee_piasters)} (منها ${money(p.driver_share_piasters)} للسائق) • <strong>صافي محلك ${money(p.merchant_net_piasters)}</strong></div></div>
      </div>`;
    }).join("");
    $("merchantPaymentsList").innerHTML =
      `<p class="muted" style="font-weight:800;margin-bottom:8px;">إجمالي المحصّل: صافي ${money(totalNet)} • عمولة المنصة ${money(totalComm)}</p>`
      + (rows || emptyState("لا توجد حركات مالية بعد", "كل طلب مقبول يسجل عمولته وصافي المحل تلقائياً.", "", ""));
  }
  if ($("merchantOrdersList")) {
    const mine = orders.filter(o => myStore && o.store_id === myStore.id);
    $("merchantOrdersList").innerHTML = mine.map(o => orderCardHTML(o, "merchant")).join("")
      || emptyState("لا توجد طلبات لمحلك بعد", "أي طلب جديد يظهر هنا لحظياً بدون تحديث الصفحة.", "", "");
  }
  if ($("ordersList")) {
    $("ordersList").innerHTML = orders.map(o => orderCardHTML(o, "customer")).join("")
      || emptyState(me ? "لا توجد طلبات بعد" : "سجّل الدخول لعرض طلباتك", me ? "أنشئ أول طلب من السلة." : "طلباتك مرتبطة بحسابك.", me ? "الذهاب للسلة" : "دخول", me ? "cart" : "auth");
  }
  if ($("driverOrdersList")) {
    const avail = orders.filter(o => o.status === "awaiting_driver");
    const mineD = orders.filter(o => o.driver_id === (me && me.id) && ["out_for_delivery", "delivered"].includes(o.status));
    $("driverOrdersList").innerHTML =
      (avail.length ? `<h3 style="margin:10px 0 8px;">طلبات متاحة</h3>` + avail.map(o => orderCardHTML(o, "driver")).join("") : "")
      + (mineD.length ? `<h3 style="margin:14px 0 8px;">طلباتي</h3>` + mineD.map(o => orderCardHTML(o, "driver")).join("") : "")
      || emptyState(me ? "لا توجد طلبات متاحة الآن" : "سجّل الدخول كصاحب مكنة", me ? "عندما يجهز محل طلباً سيظهر هنا لحظياً." : "حساب السائق يفتح له الطلبات المتاحة.", me ? "" : "دخول", "auth");
  }
  if ($("driverProfileBox")) {
    $("driverProfileBox").innerHTML = myDriver
      ? `<div class="prod-row"><div><strong>${esc(myDriver.vehicle_type)}</strong><div class="muted">مناطق التوصيل: ${esc((myDriver.areas || []).join("، ") || "غير محددة — لن تصلك طلبات")} • ${myDriver.is_available ? "متاح" : "غير متاح"}</div></div>
         <button class="btn ghost sm" onclick="toggleAvailability()">${myDriver.is_available ? "إيقاف الاستقبال" : "تشغيل الاستقبال"}</button></div>`
      : emptyState("سجّل بيانات مكنتك", "سجّل نوع مكنتك ومناطقك لتصلك الطلبات.", "", "");
  }

  if ($("adminOrdersList")) {
    $("adminOrdersList").innerHTML = orders.map(o => orderCardHTML(o, "admin")).join("")
      || emptyState(me && me.role === "admin" ? "لا توجد طلبات بعد" : "هذه اللوحة لحساب الإدارة", me && me.role === "admin" ? "ستظهر كل طلبات المنصة هنا." : "سجّل الدخول بحساب الإدارة.", "", "");
  }
  if ($("adminAuditList")) {
    const labels = { created: "إنشاء طلب", status_change: "تغيير حالة طلب", restock: "تزويد مخزون", soft_delete: "حذف منتج" };
    $("adminAuditList").innerHTML = auditLog.map(a => {
      const who = ROLE_LABEL[a.actor_role] || "غير معروف";
      const val = a.action === "status_change"
        ? `${STATUS_LABEL[a.from_value] || a.from_value} ← ${STATUS_LABEL[a.to_value] || a.to_value}`
        : a.action === "created" ? (STATUS_LABEL[a.to_value] || a.to_value)
        : (a.details ? JSON.stringify(a.details) : "");
      return `<div class="prod-row"><div><strong>${esc(labels[a.action] || a.action)}</strong> <span class="badge soft">${esc(who)}</span>
        <div class="muted">${new Date(a.created_at).toLocaleString("ar-EG")} • ${esc(a.entity)} ${a.entity_id ? esc(a.entity_id.slice(0, 8)) : ""}</div>
        <div class="muted">${esc(val)}</div></div></div>`;
    }).join("") || emptyState(me && me.role === "admin" ? "لا توجد أحداث بعد" : "هذه اللوحة لحساب الإدارة", "", "", "");
  }
  if ($("adminProductsList")) {
    $("adminProductsList").innerHTML = products.map(p => `
      <div class="prod-row">
        <div><strong>${esc(p.name)}</strong> <span class="badge soft">مخزون ${p.stock}</span> ${p.deleted_at ? '<span class="badge soft">محذوف</span>' : ""}
        <div class="muted">${money(p.price_piasters)}</div></div>
        ${p.deleted_at ? "" : `<button class="btn err sm" onclick="adminDeleteProduct('${p.id}')">حذف</button>`}
      </div>`).join("") || emptyState("لا توجد منتجات", "", "", "");
  }
  if ($("cmpOrder")) {
    const opts = orders.map(o => `<option value="${o.id}">${esc(o.order_number)}${o.stores ? " — " + esc(o.stores.name) : ""}</option>`).join("");
    $("cmpOrder").innerHTML = opts || `<option value="">لا توجد طلبات لك</option>`;
  }
  if ($("adminStats")) {
    $("adminStats").textContent = me && me.role === "admin"
      ? `المحلات: ${stores.length} | المنتجات: ${products.length} | الطلبات: ${orders.length} | الشكاوى: ${complaints.length} | إجمالي العمولات المحصّلة: ${money(payments.filter(p => p.status === "collected").reduce((a, p) => a + p.commission_piasters, 0))} | صافي المنصة: ${money(payments.filter(p => p.status === "collected").reduce((a, p) => a + p.platform_net_piasters, 0))} | مدفوع للسائقين: ${money(payments.filter(p => p.status === "collected").reduce((a, p) => a + p.driver_share_piasters, 0))}`
      : "هذه اللوحة لحساب الإدارة فقط.";
  }
  if ($("adminComplaintsList")) {
    $("adminComplaintsList").innerHTML = complaints.map(c => `
      <div class="prod-row">
        <div><strong>${esc(c.type)}</strong> ${statusBadgeComplaint(c.status)}<div class="muted">${esc(c.body)}</div>
        <div class="muted">${new Date(c.created_at).toLocaleString("ar-EG")}</div>${c.admin_reply ? `<div class="muted">رد الإدارة: ${esc(c.admin_reply)}</div>` : ""}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn ghost sm" onclick="replyComplaint('${c.id}','in_review')">قيد المراجعة</button>
          <button class="btn sm" onclick="replyComplaint('${c.id}','resolved')">تم الحل</button>
        </div>
      </div>`).join("") || emptyState("لا توجد شكاوى", "شكاوى العملاء والمحلات تظهر هنا.", "", "");
  }
  if ($("complaintsList")) {
    $("complaintsList").innerHTML = complaints.map(c => `<div class="prod-row"><div><strong>${esc(c.type)}</strong> ${statusBadgeComplaint(c.status)}<div class="muted">${esc(c.body)}</div>${c.admin_reply ? `<div class="muted">رد الإدارة: ${esc(c.admin_reply)}</div>` : ""}</div></div>`).join("")
      || emptyState("لا توجد شكاوى مسجلة", "أرسل بلاغك من النموذج أعلاه.", "", "");
  }

  if ($("accName")) $("accName").value = (me && me.full_name) || "";
  if ($("accContact")) $("accContact").value = (me && (me.phone || session?.user?.email)) || "";
  if ($("accEmail")) $("accEmail").textContent = session ? session.user.email : "غير مسجّل الدخول";
  if ($("accRole")) $("accRole").textContent = me ? (ROLE_LABEL[me.role] || me.role) : "-";
  if ($("addrArea")) $("addrArea").value = address.area || "";
  if ($("addrLine")) $("addrLine").value = address.line || "";
  if (me && me.id !== lastFormUser) {
    lastFormUser = me.id;
    if ($("oName")) $("oName").value = me.full_name || "";
    if ($("oPhone")) $("oPhone").value = me.phone || "";
  }
  if (!me) lastFormUser = null;

  renderNotifications();
  buildNav();
}

function statusBadgeComplaint(s) {
  const map = { open: "مفتوح", in_review: "قيد المراجعة", resolved: "تم الحل", rejected: "مرفوض" };
  return `<span class="badge soft">${map[s] || s}</span>`;
}

function renderCart() {
  const el = $("cartList");
  if (!el) return;
  el.innerHTML = cart.map(i => `
    <div class="prod-row">
      <div><strong>${esc(i.name)}</strong> × ${i.qty} <span class="muted">— ${money(i.unit * i.qty)}</span></div>
      <div style="display:flex;gap:6px;align-items:center;">
        <button class="btn ghost sm" onclick="changeQty('${i.product_id}',-1)">-</button>
        <button class="btn ghost sm" onclick="changeQty('${i.product_id}',1)">+</button>
        <button class="btn ghost sm" onclick="removeFromCart('${i.product_id}')">حذف</button>
      </div>
    </div>`).join("") || emptyState("السلة فارغة", "اختر منتجات من المحلات لإضافتها.", "تصفح المنتجات", "products");

  const subtotal = cart.reduce((s, i) => s + i.unit * i.qty, 0);
  const disc = cart.reduce((s, i) => s + (i.price_piasters - i.unit) * i.qty, 0);
  const couponValue = coupon && coupon.amount ? coupon.amount : 0;
  const fee = estimateFee();
  const total = Math.max(0, subtotal - couponValue + fee);
  if ($("cartTotals")) {
    $("cartTotals").textContent = cart.length
      ? `المنتجات: ${money(subtotal)} | خصم المنتجات: ${money(disc)}${couponValue ? ` | كوبون ${coupon.code}: ${money(couponValue)}` : ""} | التوصيل التقديري: ${money(fee)} | الإجمالي التقديري: ${money(total)} — يُحسب نهائياً على الخادم عند التأكيد.`
      : "السلة فارغة.";
  }
}

function estimateFee() {
  if (!cart.length) return 0;
  const hasBig = cart.some(i => i.size === "big");
  if (hasBig) return 3500;
  const v = $("oVehicle") ? $("oVehicle").value : "موتوسيكل";
  return v === "موتوسيكل" ? 1500 : v === "سيارة خاصة" ? 2500 : 3000;
}

/* ---------- السلة ---------- */
function addToCart(productId) {
  const p = products.find(x => x.id === productId);
  if (!p) return notify("المنتج غير متاح", "err");
  if (p.stock <= 0) return notify("المنتج غير متوفر بالمخزون", "err");
  if (cart.length && cart[0].store_id !== p.store_id) {
    if (!confirm("السلة تحتوي منتجات من محل آخر. سيتم إفراغ السلة وإضافة منتج هذا المحل. هل تريد المتابعة؟")) return;
    cart = []; coupon = null;
  }
  const ex = cart.find(i => i.product_id === p.id);
  if (ex) {
    if (ex.qty + 1 > p.stock) return notify("لا يوجد مخزون إضافي", "err");
    ex.qty++;
  } else {
    cart.push({ product_id: p.id, store_id: p.store_id, name: p.name, price_piasters: p.price_piasters, unit: netPrice(p), discount_percent: p.discount_percent, qty: 1, size: p.size, image_url: p.image_url, stock: p.stock });
  }
  saveCart();
  notify("تمت الإضافة للسلة", "ok");
  renderAll();
}

function changeQty(productId, d) {
  cart = cart.map(i => i.product_id === productId ? { ...i, qty: i.qty + d } : i).filter(i => i.qty > 0);
  if (!cart.length) coupon = null;
  saveCart(); renderAll();
}

function removeFromCart(productId) {
  cart = cart.filter(i => i.product_id !== productId);
  if (!cart.length) coupon = null;
  saveCart(); renderAll();
}

async function applyCoupon(code) {
  const c = (code || "").trim().toUpperCase();
  if (!c) { coupon = null; saveCart(); renderAll(); return notify("أدخل كود الخصم", "err"); }
  const { data, error } = await db.from("coupons").select("code,discount_piasters,percent,max_discount_piasters,min_subtotal_piasters").eq("code", c).eq("is_active", true).maybeSingle();
  if (error || !data) { coupon = null; saveCart(); renderAll(); return notify("كود غير صالح", "err"); }
  const subtotal = cart.reduce((s, i) => s + i.unit * i.qty, 0);
  if (subtotal < data.min_subtotal_piasters) {
    coupon = null; saveCart(); renderAll();
    return notify(`الكوبون يعمل على طلبات من ${money(data.min_subtotal_piasters)} فأكثر`, "err");
  }
  const amount = data.percent != null
    ? Math.min(Math.round(subtotal * Number(data.percent) / 100), data.max_discount_piasters || 100000000)
    : Math.min(data.discount_piasters, subtotal);
  coupon = { code: data.code, amount };
  saveCart(); renderAll();
  notify("تم تطبيق الكوبون — يُعتمد نهائياً على الخادم", "ok");
}

function toggleFav(id) {
  favorites = favorites.includes(id) ? favorites.filter(x => x !== id) : [...favorites, id];
  localStorage.setItem("talabatk_favorites", JSON.stringify(favorites));
  notify("تم تحديث المفضلة", "ok");
  renderAll();
}

function openStoreDetail(id) {
  const st = stores.find(s => s.id === id);
  if (!st) return;
  $("storeDetailName").textContent = st.name;
  $("storeDetailInfo").textContent = `${st.category || "محل"} • ${st.area || "غير محدد"}`;
  const list = products.filter(p => p.store_id === id);
  $("storeDetailProducts").innerHTML = list.map(p => productRowHTML(p)).join("")
    || emptyState("لا توجد منتجات في هذا المحل", "صاحب المحل لم يضف منتجات بعد.", "", "");
  openView("store-detail");
}

function openProductDetail(id) {
  const p = products.find(x => x.id === id);
  if (!p) return;
  $("pdTitle").textContent = p.name;
  $("pdBody").innerHTML = `
    <div style="display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap;">
      ${thumbHTML(p, "prod-thumb")}
      <div>
        <p class="muted">السعر: <strong>${money(netPrice(p))}</strong>${p.discount_percent ? ` (قبل الخصم ${money(p.price_piasters)})` : ""}</p>
        <p class="muted">المخزون: <strong>${p.stock}</strong> • الحجم: <strong>${p.size === "big" ? "كبير" : "صغير"}</strong></p>
        <p class="muted">${esc(p.spec || "مواصفات عامة")}</p>
        <button class="btn" style="margin-top:12px;" onclick="addToCart('${p.id}')">إضافة للسلة</button>
      </div>
    </div>`;
  openView("product-detail");
}

function reorder(orderId) {
  const ord = orders.find(o => o.id === orderId);
  if (!ord || !ord.order_items || !ord.order_items.length) return notify("لا توجد أصناف لإعادة الطلب", "err");
  cart = [];
  ord.order_items.forEach(it => {
    const p = products.find(x => x.id === it.product_id) || products.find(x => x.name === it.name_snapshot);
    if (p) addToCart(p.id);
  });
  openView("cart");
}

/* ---------- الطلب ---------- */
async function submitOrder() {
  if (!me) { notify("سجّل الدخول أولاً لإتمام الطلب", "err"); return openView("auth"); }
  if (!cart.length) return notify("السلة فارغة", "err");
  const name = ($("oName").value || "").trim();
  const phone = ($("oPhone").value || "").trim();
  if (!name || !phone) return notify("أدخل الاسم ورقم الموبايل", "err");
  const vehicle = $("oVehicle").value;
  const btn = $("placeOrderBtn");
  if (btn) { btn.disabled = true; btn.textContent = "جاري إنشاء الطلب..."; }
  const { data, error } = await db.rpc("create_order", {
    p_store_id: cart[0].store_id,
    p_items: cart.map(i => ({ product_id: i.product_id, quantity: i.qty })),
    p_coupon: coupon ? coupon.code : null,
    p_name: name,
    p_phone: phone,
    p_vehicle: vehicle,
    p_area: address.area || null,
    p_line: address.line || null,
    p_notes: null
  });
  if (btn) { btn.disabled = false; btn.textContent = "تأكيد الطلب"; }
  if (error) {
    const msg = /[\u0600-\u06FF]/.test(error.message || "") ? error.message : "تعذر إنشاء الطلب: " + error.message;
    return notify(msg, "err");
  }
  const order = Array.isArray(data) ? data[0] : data;
  notifications.unshift({ text: `تم إنشاء الطلب ${order.order_number} — بانتظار قبول المحل`, time: "الآن" });
  cart = []; coupon = null; saveCart();
  await loadMine(); await loadPublic(); renderAll();
  openView("orders");
  notify(`تم إنشاء الطلب ${order.order_number} ووصل للمحل فوراً`, "ok");
  const msg = `*طلب جديد - طلباتك (${order.order_number})*\nالاسم: ${name}\nالموبايل: ${phone}\nالعنوان: ${address.area || "غير محدد"} ${address.line || ""}\nالوسيلة: ${vehicle}`;
  if ($("waShare")) {
    $("waShare").style.display = "inline-block";
    $("waShare").onclick = () => window.open("https://wa.me/?text=" + encodeURIComponent(msg), "_blank");
  }
}

async function changeStatus(orderId, status) {
  const { data, error } = await db.rpc("set_order_status", { p_order_id: orderId, p_status: status });
  if (error) return notify(error.message, "err");
  notify("تم تحديث حالة الطلب", "ok");
  await loadMine(); await loadPublic(); renderAll();
}

/* ---------- المحل ---------- */
async function registerStore() {
  if (!me) { notify("سجّل الدخول كصاحب محل أولاً", "err"); return openView("auth"); }
  if (me.role !== "merchant" && me.role !== "admin") return notify("حسابك ليس حساب صاحب محل. أنشئ حساب صاحب محل من صفحة الدخول.", "err");
  const name = ($("srName").value || "").trim();
  if (!name) return notify("اكتب اسم المحل", "err");
  const { data, error } = await db.from("stores").insert({
    owner_id: me.id, name,
    category: ($("srCat").value || "").trim() || "عام",
    area: ($("srArea").value || "").trim() || null,
    phone: ($("srPhone").value || "").trim() || null
  }).select().single();
  if (error) return notify(error.message, "err");
  notify("تم حفظ المحل وإنشاء قسمه", "ok");
  myStore = data;
  await loadPublic(); await loadMine(); renderAll();
  openStoreDetail(data.id);
}

async function uploadProductImage(file, storeId) {
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
  const path = `${me.id}/${storeId}/${Date.now()}.${ext}`;
  const { error } = await db.storage.from("product-images").upload(path, file, { upsert: false, contentType: file.type });
  if (error) throw error;
  const { data } = db.storage.from("product-images").getPublicUrl(path);
  return data.publicUrl;
}

async function merchantAddProduct() {
  if (!me) { notify("سجّل الدخول أولاً", "err"); return openView("auth"); }
  const storeId = $("mStoreSel").value;
  if (!storeId) return notify("أنشئ محلك أولاً من صفحة تسجيل محل", "err");
  const name = ($("mpName").value || "").trim();
  const price = Number($("mpPrice").value);
  if (!name || !price || price <= 0) return notify("أكمل الاسم والسعر", "err");
  let imageUrl = null;
  const fileInput = $("mpImage");
  if (fileInput && fileInput.files && fileInput.files[0]) {
    try { imageUrl = await uploadProductImage(fileInput.files[0], storeId); }
    catch (e) { notify("تعذر رفع الصورة: " + e.message, "err"); }
  }
  const qty = Number($("mpStock").value) || 0;
  const { data: created, error } = await db.from("products").insert({
    store_id: storeId, name,
    category: ($("mpCat") ? ($("mpCat").value || "").trim() : null) || null,
    size: $("mpSize").value,
    price_piasters: Math.round(price * 100),
    discount_percent: $("mpDiscount") ? Number($("mpDiscount").value || 0) : 0,
    spec: ($("mpSpec") ? ($("mpSpec").value || "").trim() : null) || null,
    image_url: imageUrl
  }).select("id").single();
  if (error) return notify(error.message, "err");
  if (qty > 0 && created) {
    const r = await db.rpc("restock_product", { p_product_id: created.id, p_quantity: qty });
    if (r.error) notify("تمت إضافة المنتج، لكن تعذر تزويد المخزون: " + r.error.message, "err");
  }
  notify("تمت إضافة المنتج", "ok");
  $("mpName").value = ""; $("mpPrice").value = ""; $("mpStock").value = "10";
  if (fileInput) fileInput.value = "";
  await loadPublic(); await loadMine(); renderAll();
}

async function restock(productId) {
  const raw = prompt("كم كمية تضيفها للمخزون؟", "10");
  if (raw === null) return;
  const qty = Number(raw);
  if (!qty || qty <= 0) return notify("كمية غير صالحة", "err");
  const { error } = await db.rpc("restock_product", { p_product_id: productId, p_quantity: qty });
  if (error) return notify(error.message, "err");
  notify("تم تزويد المخزون وتسجيل العملية", "ok");
  await loadPublic(); await loadMine(); renderAll();
}

async function adminDeleteProduct(productId) {
  const reason = prompt("سبب الحذف (اختياري):", "");
  const { error } = await db.rpc("admin_delete_product", { p_product_id: productId, p_reason: reason || null });
  if (error) return notify(error.message, "err");
  notify("تم حذف المنتج (حذف ناعم) وتسجيله في السجل", "ok");
  await loadPublic(); await loadMine(); renderAll();
}

async function registerDriver() {
  if (!me) { notify("سجّل الدخول أولاً", "err"); return openView("auth"); }
  if (me.role !== "driver" && me.role !== "admin") return notify("حسابك ليس حساب صاحب مكنة", "err");
  const areas = ($("drZones").value || "").split(/[,،]/).map(x => x.trim()).filter(Boolean);
  if (!areas.length) return notify("اكتب منطقة واحدة على الأقل — بدونها لن تصلك طلبات", "err");
  const payload = {
    user_id: me.id,
    vehicle_type: $("drType").value,
    zones: areas.join(", "),
    areas: areas,
    phone: ($("drPhone").value || "").trim() || null
  };
  const { error } = await db.from("drivers").upsert(payload, { onConflict: "user_id" });
  if (error) return notify(error.message, "err");
  notify("تم حفظ بيانات المكنة", "ok");
  await loadMine(); renderAll();
  openView("driver-portal");
}

async function toggleAvailability() {
  if (!myDriver) return;
  const { error } = await db.from("drivers").update({ is_available: !myDriver.is_available }).eq("user_id", me.id);
  if (error) return notify(error.message, "err");
  await loadMine(); renderAll();
}

/* ---------- الحساب والعنوان ---------- */
async function saveAccount() {
  if (!me) return notify("سجّل الدخول أولاً", "err");
  const { error } = await db.from("profiles").update({
    full_name: ($("accName").value || "").trim(),
    phone: ($("accContact").value || "").trim()
  }).eq("id", me.id);
  if (error) return notify(error.message, "err");
  notify("تم حفظ الملف", "ok");
  await afterAuth();
}

function saveAddress() {
  address = { area: ($("addrArea").value || "").trim(), line: ($("addrLine").value || "").trim() };
  localStorage.setItem("talabatk_address", JSON.stringify(address));
  notify("تم حفظ العنوان", "ok");
  renderAll();
}

function setRole() {
  notify("الدور محدد من نوع الحساب وقت التسجيل ولا يُغيَّر من المتصفح", "err");
}

async function submitComplaint() {
  if (!me) { notify("سجّل الدخول أولاً", "err"); return openView("auth"); }
  const body = ($("cmpText").value || "").trim();
  if (!body) return notify("اكتب تفاصيل البلاغ", "err");
  const orderId = $("cmpOrder") ? $("cmpOrder").value : "";
  if (!orderId) return notify("اختر الطلب المرتبط بالبلاغ", "err");
  const { error } = await db.from("complaints").insert({
    author_id: me.id,
    order_id: orderId,
    type: $("cmpType").value,
    body
  });
  if (error) return notify(error.message, "err");
  $("cmpText").value = "";
  notify("تم إرسال البلاغ", "ok");
  await loadMine(); renderAll();
}

async function replyComplaint(id, status) {
  const { error } = await db.rpc("update_complaint_status", { p_complaint_id: id, p_status: status });
  if (error) return notify(error.message, "err");
  notify("تم تحديث البلاغ", "ok");
  await loadMine(); renderAll();
}

function clearNotifications() {
  notifications = [];
  renderNotifications();
}

/* ---------- التشغيل ---------- */
async function boot() {
  setAuthMode("signin");
  await loadPublic();
  const { data } = await db.auth.getSession();
  session = data.session;
  if (session) {
    const { data: prof } = await db.from("profiles").select("id,full_name,phone,role").eq("id", session.user.id).maybeSingle();
    me = prof || { id: session.user.id, full_name: session.user.email, role: "customer" };
    await loadMine();
    subscribeRealtime();
  }
  db.auth.onAuthStateChange(async (event, s) => {
    if (event === "PASSWORD_RECOVERY") {
      openView("auth");
      $("recoveryCard").style.display = "block";
      notify("أدخل كلمة المرور الجديدة", "ok");
      return;
    }
    if (event === "SIGNED_OUT") {
      session = null; me = null; myStore = null; myDriver = null; orders = []; complaints = [];
      renderAll();
    }
  });
  renderAll();
  booted = true;
}

document.addEventListener("DOMContentLoaded", boot);
