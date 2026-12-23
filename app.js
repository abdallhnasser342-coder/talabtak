
  const ORDER_FLOW = ["تم الإنشاء", "بانتظار المحل", "جاري التجهيز", "بانتظار مكنة", "قيد التوصيل", "تم التسليم"];
  const ROLES = ["عميل", "صاحب محل", "صاحب مكنة", "إدارة"];
  const PRODUCT_TYPES = ["الكل", "بقالة", "أثاث", "مطاعم", "إلكترونيات", "ملابس", "صيدليات", "عام"];

  const DEMO_DATA = {
    stores: [
      { id: "st-demo-1", name: "مخبز وبقالة مثال", cat: "بقالة", area: "غير محدد", phone: "201000000000", isDemo: true },
      { id: "st-demo-2", name: "معرض أثاث مثال", cat: "أثاث", area: "غير محدد", phone: "201000000000", isDemo: true }
    ],
    products: [
      { id: 101, storeId: "st-demo-1", name: "صندوق مواد غذائية (مثال)", cat: "بقالة", size: "small", price: 180, stock: 12, spec: "تعبئة قياسية", imageUrl: "", isDemo: true },
      { id: 102, storeId: "st-demo-2", name: "طاولة خشب كبيرة (مثال)", cat: "أثاث", size: "big", price: 1450, stock: 4, spec: "تحتاج تروسيكل أو نقل", imageUrl: "", isDemo: true }
    ],
    drivers: [
      { id: "dr-demo-1", name: "سائق تجريبي", type: "موتوسيكل", zones: "مثال", phone: "201000000000", isDemo: true }
    ]
  };

  /* حالة التطبيق — تُملأ من قاعدة البيانات */
const DRAWER_ITEMS = [
    { id: "products", label: "المنتجات", group: "التسوق" },
    { id: "favorites", label: "المفضلة والعروض", group: "التسوق" },
    { id: "addresses", label: "العناوين", group: "التسوق" },
    { id: "store-reg", label: "تسجيل محل", group: "الشركاء" },
    { id: "merchant", label: "واجهة صاحب المحل", group: "الشركاء" },
    { id: "driver-reg", label: "تسجيل مكنة", group: "الشركاء" },
    { id: "driver-portal", label: "واجهة السائق", group: "الشركاء" },
    { id: "support", label: "الإشعارات والشكاوى", group: "الإدارة والدعم" },
    { id: "admin", label: "لوحة الإدارة", group: "الإدارة والدعم" },
    { id: "about", label: "من نحن", group: "المعلومات" },
    { id: "privacy", label: "سياسة الخصوصية", group: "المعلومات" },
    { id: "terms", label: "الشروط والأحكام", group: "المعلومات" }
  ];

  let activeView = "home";
  const SUPABASE_URL = "https://vkwkrmvnfskxltvidrut.supabase.co";
  const SUPABASE_ANON_KEY = "sb_publishable_1dX0n6lu31ti9bbglclZmw_9M0kAQ_7";
  const db = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" } });
  const STATUS_KEY = { "تم الإنشاء":"created","بانتظار المحل":"awaiting_store","جاري التجهيز":"preparing","بانتظار مكنة":"awaiting_driver","قيد التوصيل":"out_for_delivery","تم التسليم":"delivered","ملغي":"cancelled" };
  const STATUS_LABEL = { created:"تم الإنشاء", awaiting_store:"بانتظار المحل", preparing:"جاري التجهيز", awaiting_driver:"بانتظار مكنة", out_for_delivery:"قيد التوصيل", delivered:"تم التسليم", cancelled:"ملغي" };
  const ROLE_LABEL = { customer:"عميل", merchant:"صاحب محل", driver:"صاحب مكنة", admin:"إدارة" };
  let session = null, me = null, myStore = null, myDriver = null, lastFormUser = null, authMode = "signin", realtimeChannel = null;
  let state = {
    role: "عميل",
    address: JSON.parse(localStorage.getItem("talabatk_address") || '{"area":"","line":""}'),
    account: { name: "", contact: "" },
    stores: [], products: [], drivers: [], favorites: [],
    cart: JSON.parse(localStorage.getItem("talabatk_cart") || "[]"),
    coupon: null, couponDiscount: 0,
    orders: [], notifications: [], complaints: [], rates: {}
  };
  function saveCart() { localStorage.setItem("talabatk_cart", JSON.stringify(state.cart)); }
  const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
  function arNum(x) { return String(x).replace(/[0-9]/g, function (d) { return AR_DIGITS[+d]; }); }
  function rateOf(storeId) { const r = state.rates[storeId]; return (r === undefined || r === null) ? 0.10 : Number(r); }
  function ratePct(storeId) { return Math.round(rateOf(storeId) * 1000) / 10; }
  function rateLabel(storeId) { return arNum(ratePct(storeId)) + "٪"; }
  function merchantKeepsPct(storeId) { return Math.round((100 - ratePct(storeId)) * 10) / 10; }
  let activeStoreId = null;
  let activeProductType = "الكل";
  let draftProductImage = "";

  function commit() { renderAll(); }

  function notify(msg, type = "ok") {
    const t = document.getElementById("toast");
    t.textContent = msg;
    t.className = "toast " + type;
    t.style.display = "block";
    clearTimeout(window.__toastTimer);
    window.__toastTimer = setTimeout(() => { t.style.display = "none"; }, 2400);
  }

  function runLoading(cb) {
    const bar = document.getElementById("loadingBar");
    bar.style.width = "75%";
    setTimeout(() => { cb(); bar.style.width = "100%"; setTimeout(() => { bar.style.width = "0%"; }, 220); }, 120);
  }

  function openView(id) {
    runLoading(() => {
      activeView = id;
      document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
      document.getElementById("v-" + id)?.classList.add("active");
      updateBottomNav();
      buildDrawer();
      window.scrollTo(0, 0);
    });
  }

  function updateBottomNav() {
    document.querySelectorAll(".bnav-btn").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.view === activeView);
    });
  }

  function toggleDrawer(open) {
    document.getElementById("drawer").classList.toggle("open", open);
    document.getElementById("drawerBackdrop").style.display = open ? "block" : "none";
  }

  function buildDrawer() {
    const drawer = document.getElementById("drawerList");
    drawer.innerHTML = "";
    const groups = [...new Set(DRAWER_ITEMS.map(n => n.group))];
    groups.forEach(g => {
      const gt = document.createElement("div"); gt.className = "drawer-group"; gt.textContent = g; drawer.appendChild(gt);
      DRAWER_ITEMS.filter(n => n.group === g).forEach(n => {
        const item = document.createElement("button");
        item.className = "drawer-item" + (n.id === activeView ? " active" : "");
        item.textContent = n.label;
        item.onclick = () => { openView(n.id); toggleDrawer(false); };
        drawer.appendChild(item);
      });
    });
  }

  function renderProductMedia(p, large = false) {
    if (p.imageUrl) return `<img src="${p.imageUrl}" alt="${p.name}">`;
    const color = p.size === "big" ? "#222222" : "#f55905";
    const s = large ? 64 : 42;
    return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none"><rect x="3" y="5" width="18" height="14" rx="3" stroke="${color}" stroke-width="2.2"/><path d="M3 10h18" stroke="${color}" stroke-width="2"/></svg>`;
  }

  function previewProductImage(input) {
    const file = input.files?.[0];
    const box = document.getElementById("mpImagePreview");
    if (!file) { draftProductImage = ""; box.style.display = "none"; box.innerHTML = ""; return; }
    const reader = new FileReader();
    reader.onload = () => {
      draftProductImage = String(reader.result || "");
      box.innerHTML = `<img src="${draftProductImage}" alt="معاينة المنتج">`;
      box.style.display = "flex";
    };
    reader.readAsDataURL(file);
  }

  function productRowHTML(p) {
    const st = state.stores.find(s => s.id === p.storeId);
    const fav = state.favorites.includes(p.id);
    return `
      <div class="prod-row">
        <div class="prod-left">
          <div class="prod-thumb">${renderProductMedia(p)}</div>
          <div>
            <span class="badge ${p.size === "big" ? "big" : "small"}">${p.size === "big" ? "كبير" : "صغير"}</span>
            <span class="badge soft">${p.cat || "عام"}</span>
            ${p.isDemo ? '<span class="badge soft">مثال</span>' : ""}
            <strong>${p.name}</strong>
            <div class="muted">${st ? st.name : "محل"} • المخزون: ${p.stock} • ${p.spec || ""}</div>
          </div>
        </div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <strong>${p.price} ج.م</strong>
          <button class="btn ghost sm" onclick="openProductDetail('${p.id}')">التفاصيل</button>
          <button class="btn ghost sm" onclick="toggleFav('${p.id}')">${fav ? "★" : "☆"}</button>
          <button class="btn sm" onclick="addToCart('${p.id}')">+ أضف</button>
        </div>
      </div>`;
  }

  function emptyState(title, desc, btnLabel, viewId) {
    return `<div class="empty-box"><strong>${title}</strong><p class="muted">${desc}</p>${btnLabel ? `<button class="btn sm" style="margin-top:10px;" onclick="openView('${viewId}')">${btnLabel}</button>` : ""}</div>`;
  }

  function buildProductTypesStrip() {
    const strip = document.getElementById("productTypesStrip");
    if (!strip) return;
    const extraCats = state.products.map(p => p.cat).filter(c => c && !PRODUCT_TYPES.includes(c));
    const types = [...PRODUCT_TYPES, ...new Set(extraCats)];
    strip.innerHTML = types.map(t => `
      <button class="type-chip ${activeProductType === t ? "active" : ""}" onclick="setProductType('${t}')">${t}</button>
    `).join("");
  }

  function setProductType(type) { activeProductType = type; renderAll(); }

  function startMerchantSignup() {
    if (me && me.role === "merchant") { openView("store-reg"); return; }
    openView("auth");
    setAuthMode("signup");
    const roleSel = document.getElementById("authRole");
    if (roleSel) roleSel.value = "merchant";
    notify("اختار «صاحب محل» وكمّل بياناتك — الحساب بيفتح واجهة المحل على طول", "ok");
  }

  function merchantInvitePanel() {
    return `<div class="card" style="text-align:center;padding:26px 18px;">
      <div style="font-size:42px;line-height:1">🏪</div>
      <h2 style="margin:10px 0 6px">المنصة لسه جديدة — كن أول محل</h2>
      <p class="muted" style="margin:0 auto 16px;max-width:520px">مفيش منتجات معروضة لحد الآن. سجّل محلك، ضيف منتجاتك بصورها وأسعارها، وأول ما عميل يطلب هتلاقي الطلب مستنيك هنا على طول.</p>
      <button class="btn wa" onclick="startMerchantSignup()">سجّل محلك</button>
    </div>`;
  }

  function categoryInviteLine() {
    return `<div class="empty-box"><strong>مفيش منتجات في النوع ده لسه</strong><p class="muted">لو عندك محل بيبيع النوع ده، سجّله وضيف منتجاتك — أول محل يظهر هنا.</p><button class="btn wa sm" onclick="startMerchantSignup()">سجّل محلك</button></div>`;
  }

  function renderAll() {
    const cartCount = state.cart.reduce((s, i) => s + i.qty, 0);
    const badge = document.getElementById("cartBadge");
    if (badge) { badge.textContent = cartCount; badge.classList.toggle("hidden", cartCount === 0); }

    buildProductTypesStrip();

    const q = (document.getElementById("searchInput")?.value || "").trim().toLowerCase();
    const storesFiltered = state.stores.filter(s => !q || s.name.toLowerCase().includes(q) || s.cat.toLowerCase().includes(q));
    const prodsFiltered = state.products.filter(p => !q || p.name.toLowerCase().includes(q) || p.cat.toLowerCase().includes(q));
    const homeProdsFiltered = prodsFiltered.filter(p => activeProductType === "الكل" || p.cat === activeProductType);

    const storeCards = storesFiltered.map(s => `
      <div class="store-card" onclick="openStoreDetail('${s.id}')">
        <div class="thumb">${renderProductMedia({ size: "small", name: s.name, imageUrl: "" })}</div>
        <div style="padding:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>${s.name}</strong>
            ${s.isDemo ? '<span class="badge soft">مثال</span>' : ""}
          </div>
          <div class="muted">${s.cat} • ${s.area}</div>
        </div>
      </div>`).join("");

    document.getElementById("homeStoresGrid").innerHTML = storeCards || emptyState("لا توجد محلات", "سجّل أول محل ليظهر قسمه هنا.", "تسجيل محل", "store-reg");
    document.getElementById("allStoresGrid").innerHTML = storeCards || emptyState("لا توجد محلات", "أضف محلاً جديداً للبدء.", "تسجيل محل", "store-reg");

    document.getElementById("homeProductsList").innerHTML = homeProdsFiltered.map(productRowHTML).join("") || (state.products.length === 0 ? merchantInvitePanel() : categoryInviteLine());
    document.getElementById("allProductsList").innerHTML = prodsFiltered.map(productRowHTML).join("") || emptyState("لا توجد منتجات", "القائمة فارغة حالياً.", "إضافة منتج", "merchant");

    // إدارة المحلات (تعديل وحذف)
    document.getElementById("merchantStoresList").innerHTML = state.stores.map(s => `
      <div class="prod-row">
        <div>
          <strong>${s.name}</strong>
          ${s.isDemo ? '<span class="badge soft">مثال</span>' : ""}
          <div class="muted">${s.cat} • ${s.area} ${s.phone ? "• " + s.phone : ""}</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn ghost sm" onclick="openStoreDetail('${s.id}')">عرض</button>
          <button class="btn dark sm" onclick="startEditStore('${s.id}')">تعديل</button>
          <button class="btn err sm" onclick="deleteStore('${s.id}')">إلغاء / حذف</button>
        </div>
      </div>`).join("") || emptyState("لا توجد محلات مسجلة", "سجّل محلاً جديداً للبدء.", "تسجيل محل", "store-reg");

    const favs = state.products.filter(p => state.favorites.includes(p.id));
    document.getElementById("favoritesList").innerHTML = favs.map(productRowHTML).join("") || emptyState("المفضلة فارغة", "اضغط على ☆ بجانب أي منتج لحفظه هنا.", "", "");

    const sub = state.cart.reduce((s, i) => s + i.price * i.qty, 0);
    document.getElementById("cartList").innerHTML = state.cart.map(i => `
      <div class="prod-row">
        <div><strong>${i.name}</strong> × ${i.qty}</div>
        <div style="display:flex;gap:6px;align-items:center;">
          <button class="btn ghost sm" onclick="changeQty('${i.id}',-1)">-</button>
          <button class="btn ghost sm" onclick="changeQty('${i.id}',1)">+</button>
        </div>
      </div>`).join("") || emptyState("السلة فارغة", "اختر منتجات من المحلات لإضافتها.", "تصفح المنتجات", "products");
    document.getElementById("cartTotals").textContent = state.cart.length ? `المنتجات: ${sub} ج.م${state.coupon ? ` | كوبون ${state.coupon.code}: ${state.couponDiscount} ج.م` : ""} | التوصيل يُحسب عند التأكيد | الإجمالي التقديري: ${Math.max(0, sub - state.couponDiscount)} ج.م — الحساب النهائي على الخادم` : "السلة فارغة.";

    const mSel = document.getElementById("mStoreSel");
    if (mSel) mSel.innerHTML = state.stores.map(s => `<option value="${s.id}">${s.name}</option>`).join("");
    document.getElementById("merchantProductsList").innerHTML = state.products.map(productRowHTML).join("");
    const rateLine = document.getElementById("merchantRateLine");
    if (rateLine) rateLine.innerHTML = myStore
      ? `عمولتك على البضاعة: <strong>${rateLabel(myStore.id)}</strong> — الباقي ليك ${arNum(merchantKeepsPct(myStore.id))}٪ من قيمة البضاعة بعد خصوماتك (التوصيل له حسابه لوحده).`
      : (me && me.role === "admin" ? "الإدارة: تحدد عمولة كل محل من قسم «عمولة المحلات» تحت." : "");
    renderAdminCommissions();

    document.getElementById("ordersList").innerHTML = state.orders.map(o => {
      const idx = ORDER_FLOW.indexOf(o.status);
      const next = ORDER_FLOW[Math.min(ORDER_FLOW.length - 1, idx + 1)];
      const mine = !!(me && me.role === "merchant" && myStore && o.storeId === myStore.id);
      const modeLabel = o.mode === "merchant" ? "توصيل المحل" : "توصيل المنصة";
      const modeHint = o.mode === "merchant" ? `التوصيل ٢٠ ج.م ليك — عمولة المنصة ${rateLabel(o.storeId)} على البضاعة فقط` : ((mine && o.selfAvail) ? "مفيش سائق متاح في المنطقة — تقدر توصّل بنفسك" : "التوصيل عبر سائق المنصة");
      let actions = "";
      if (mine && o.mode !== "merchant" && o.selfAvail && ["تم الإنشاء","بانتظار المحل","جاري التجهيز"].indexOf(o.status) >= 0) {
        actions += `<button class="btn wa sm" onclick="takeSelfDelivery('${o.id}')">التوصيل على المحل</button>`;
      }
      if (mine && o.mode === "merchant" && o.status === "جاري التجهيز") {
        actions += `<button class="btn wa sm" onclick="merchantStartDelivery('${o.id}')">خرجت للتوصيل</button>`;
      }
      if (mine && o.mode === "merchant" && o.status === "قيد التوصيل") {
        actions += `<button class="btn wa sm" onclick="advanceOrder('${o.id}','تم التسليم')">تم التسليم</button>`;
      }
      if (!actions) {
        actions += `<button class="btn ghost sm" onclick="advanceOrder('${o.id}','${next}')">تحديث: ${next}</button>`;
      }
      actions += `<button class="btn sm" onclick="reorder('${o.id}')">إعادة طلب</button>`;
      return `<div class="prod-row">
        <div><strong>${o.id}</strong> — ${o.name} <span class="badge small">${o.status}</span> <span class="badge soft">${modeLabel}</span><div class="muted">الوسيلة: ${o.vehicle} • ${modeHint}</div></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">${actions}</div>
      </div>`;
    }).join("") || emptyState("لا توجد طلبات بعد", "أنشئ أول طلب من السلة لمتابعة حالاته.", "الذهاب للسلة", "cart");

    document.getElementById("driverOrdersList").innerHTML = state.orders.filter(o => o.mode !== "merchant").map(o => `
      <div class="prod-row">
        <div><strong>${o.id}</strong> — ${o.name} <span class="badge soft">${o.status}</span></div>
        <div style="display:flex;gap:6px;">
          <button class="btn wa sm" onclick="advanceOrder('${o.id}','${o.status==='قيد التوصيل'?'تم التسليم':'قيد التوصيل'}')">${o.status==='قيد التوصيل'?'تم التسليم':'قبول وتوصيل'}</button>
          <button class="btn err sm" onclick="advanceOrder('${o.id}','بانتظار مكنة')">رفض / إعادة إسناد</button>
        </div>
      </div>`).join("") || emptyState("لا توجد طلبات متاحة للسائقين", "عند إنشاء طلب سيظهر هنا لقبوله أو رفضه.", "", "");

    document.getElementById("roleTabs").innerHTML = ROLES.map(r => `
      <button class="role-tab ${state.role === r ? "active" : ""}" onclick="setRole('${r}')">${r}</button>
    `).join("");
    document.getElementById("accName").value = state.account.name || "";
    document.getElementById("accContact").value = state.account.contact || "";
    document.getElementById("addrArea").value = state.address.area || "";
    document.getElementById("addrLine").value = state.address.line || "";

    document.getElementById("notificationsList").innerHTML = state.notifications.map(n => `<div class="prod-row"><div>${n.text}</div><span class="muted">${n.time}</span></div>`).join("") || emptyState("لا توجد إشعارات", "", "", "");
    const cmpHtml = state.complaints.map(c => `<div class="prod-row"><div><strong>${c.type}</strong> — ${c.text}</div></div>`).join("") || emptyState("لا توجد شكاوى مسجلة", "", "", "");
    document.getElementById("complaintsList").innerHTML = cmpHtml;
    document.getElementById("adminComplaintsList").innerHTML = cmpHtml;
    document.getElementById("adminStats").textContent = `المحلات: ${state.stores.length} | المنتجات: ${state.products.length} | السائقون: ${state.drivers.length} | الطلبات: ${state.orders.length} | الشكاوى: ${state.complaints.length}`;

    if (activeView === "store-detail" && activeStoreId) {
      renderStoreDetail(activeStoreId);
    }
  }

  function renderStoreDetail(id) {
    const st = state.stores.find(s => s.id === id);
    if (!st) { openView("stores"); return; }
    document.getElementById("storeDetailName").textContent = st.name;
    document.getElementById("storeDetailInfo").textContent = `${st.cat} • ${st.area}`;
    document.getElementById("storeDetailActions").innerHTML = `
      <button class="btn dark sm" onclick="openView('merchant');startEditStore('${st.id}')">تعديل</button>
      <button class="btn err sm" onclick="deleteStore('${st.id}')">إلغاء المحل</button>
      <button class="btn ghost sm" onclick="openView('stores')">← رجوع</button>
    `;
    const list = state.products.filter(p => p.storeId === id);
    document.getElementById("storeDetailProducts").innerHTML = list.map(productRowHTML).join("") || emptyState("لا توجد منتجات في هذا المحل", "أضف منتجاً من واجهة صاحب المحل.", "إضافة منتج", "merchant");
  }

  function openStoreDetail(id) {
    activeStoreId = id;
    renderStoreDetail(id);
    openView("store-detail");
  }

  function startEditStore(id) {
    const st = state.stores.find(s => s.id === id); if (!st) return;
    esId.value = st.id;
    esName.value = st.name;
    esCat.value = st.cat;
    esArea.value = st.area;
    esPhone.value = st.phone || "";
    const box = document.getElementById("editStoreBox");
    box.classList.add("open");
    box.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function closeStoreEdit() {
    document.getElementById("editStoreBox").classList.remove("open");
    esId.value = "";
  }

  async function saveStoreEdit() {
    const id = document.getElementById("esId").value;
    const name = document.getElementById("esName").value.trim();
    if (!id || !name) return notify("اسم المحل مطلوب", "err");
    const { error } = await db.from("stores").update({
      name,
      category: document.getElementById("esCat").value.trim() || "عام",
      area: document.getElementById("esArea").value.trim() || null,
      phone: document.getElementById("esPhone").value.trim() || null
    }).eq("id", id);
    if (error) return notify(error.message, "err");
    closeStoreEdit();
    notify("تم تحديث بيانات المحل", "ok");
    await loadAll(); renderAll();
  }

  async function deleteStore(id) {
    const st = state.stores.find(s => s.id === id);
    if (!st) return;
    if (!confirm(`هل أنت متأكد من إلغاء المحل «${st.name}»؟ سيختفي من الموقع وتُخفى منتجاته.`)) return;
    const { error } = await db.from("stores").update({ is_active: false }).eq("id", id);
    if (error) return notify(error.message, "err");
    notify("تم إلغاء المحل", "ok");
    await loadAll(); renderAll(); openView("merchant");
  }

  function openProductDetail(id) {
    const p = state.products.find(x => x.id === id); if (!p) return;
    document.getElementById("pdTitle").textContent = p.name;
    document.getElementById("pdBody").innerHTML = `<div class="pd-hero-img">${renderProductMedia(p, true)}</div><p class="muted">النوع: <strong>${p.cat || "عام"}</strong> • السعر: <strong>${p.price} ج.م</strong> • المخزون: <strong>${p.stock}</strong> • الحجم: <strong>${p.size === "big" ? "كبير" : "صغير"}</strong></p><p class="muted" style="margin-top:6px;">${p.spec || "مواصفات عامة"}</p><button class="btn" style="margin-top:12px;" onclick="addToCart('${p.id}')">إضافة للسلة</button>`;
    openView("product-detail");
  }

  async function toggleFav(id) {
    if (!me) { notify("سجّل الدخول لحفظ المفضلة", "err"); return openView("auth"); }
    const has = state.favorites.includes(id);
    const { error } = has
      ? await db.from("favorites").delete().eq("user_id", me.id).eq("product_id", id)
      : await db.from("favorites").insert({ user_id: me.id, product_id: id });
    if (error) return notify(error.message, "err");
    notify("تم تحديث المفضلة", "ok");
    await loadAll(); renderAll();
  }

  function addToCart(id) {
    const p = state.products.find(x => x.id === id); if (!p || p.stock <= 0) return notify("المنتج غير متاح بالمخزون", "err");
    const ex = state.cart.find(x => x.id === id);
    if (ex) ex.qty++; else state.cart.push({ ...p, qty: 1 });
    notify("تمت الإضافة للسلة", "ok"); commit();
  }

  function changeQty(id, d) {
    state.cart = state.cart.map(i => i.id === id ? { ...i, qty: i.qty + d } : i).filter(i => i.qty > 0);
    commit();
  }

  async function applyCoupon(code) {
    const c = (code || "").trim().toUpperCase();
    if (!c) { state.coupon = null; state.couponDiscount = 0; saveCart(); renderAll(); return notify("أدخل كود الخصم", "err"); }
    const { data, error } = await db.from("coupons").select("code,discount_piasters,percent,max_discount_piasters,min_subtotal_piasters").eq("code", c).eq("is_active", true).maybeSingle();
    if (error || !data) { state.coupon = null; state.couponDiscount = 0; saveCart(); renderAll(); return notify("كود غير صالح", "err"); }
    const subtotal = state.cart.reduce((s, i) => s + i.price * i.qty, 0);
    if (subtotal < data.min_subtotal_piasters / 100) {
      state.coupon = null; state.couponDiscount = 0; saveCart(); renderAll();
      return notify(`الكوبون يعمل على طلبات من ${data.min_subtotal_piasters / 100} ج.م فأكثر`, "err");
    }
    const amount = data.percent != null
      ? Math.min(Math.round(subtotal * Number(data.percent) / 100), (data.max_discount_piasters || 100000000) / 100)
      : Math.min(data.discount_piasters / 100, subtotal);
    state.coupon = { code: data.code, amount };
    state.couponDiscount = amount;
    saveCart(); renderAll();
    notify("تم تطبيق الكوبون — يُعتمد نهائياً على الخادم", "ok");
  }

  async function submitOrder() {
    if (!me) { notify("سجّل الدخول أولاً لإتمام الطلب", "err"); return openView("auth"); }
    if (!state.cart.length) return notify("السلة فارغة", "err");
    const name = document.getElementById("oName").value.trim();
    const phone = document.getElementById("oPhone").value.trim();
    if (!name || !phone) return notify("أدخل الاسم ورقم الموبايل", "err");
    const vehicle = document.getElementById("oVehicle").value;
    const storeId = state.cart[0].storeId;
    const btn = document.getElementById("placeOrderBtn");
    if (btn) { btn.disabled = true; btn.textContent = "جاري إنشاء الطلب..."; }
    const { data, error } = await db.rpc("create_order", {
      p_store_id: storeId,
      p_items: state.cart.map(i => ({ product_id: i.id, quantity: i.qty })),
      p_coupon: state.coupon ? state.coupon.code : null,
      p_name: name, p_phone: phone, p_vehicle: vehicle,
      p_area: state.address.area || null, p_line: state.address.line || null, p_notes: null
    });
    if (btn) { btn.disabled = false; btn.textContent = "تأكيد الطلب"; }
    if (error) {
      const msg = /[\u0600-\u06FF]/.test(error.message || "") ? error.message : "تعذر إنشاء الطلب: " + error.message;
      return notify(msg, "err");
    }
    const order = Array.isArray(data) ? data[0] : data;
    state.cart = []; state.coupon = null; state.couponDiscount = 0; saveCart();
    await loadAll(); renderAll(); openView("orders");
    notify(`تم إنشاء الطلب ${order.order_number} ووصل للمحل فوراً`, "ok");
  }

  async function advanceOrder(id, nextStatus) {
    const ord = state.orders.find(o => o.id === id);
    if (!ord) return notify("الطلب غير موجود", "err");
    const key = STATUS_KEY[nextStatus] || nextStatus;
    const { error } = await db.rpc("set_order_status", { p_order_id: ord.uuid, p_status: key });
    if (error) return notify(error.message, "err");
    notify("تم تحديث حالة الطلب", "ok");
    await loadAll(); renderAll();
  }

  async function reorder(id) {
    const ord = state.orders.find(o => o.id === id);
    if (!ord || !ord.items || !ord.items.length) return notify("لا توجد أصناف لإعادة الطلب", "err");
    state.cart = [];
    ord.items.forEach(it => {
      const p = state.products.find(x => x.name === it.name);
      if (p) addToCart(p.id);
    });
    openView("cart");
  }

  async function registerStore() {
    if (!me) { notify("سجّل الدخول كصاحب محل أولاً", "err"); return openView("auth"); }
    if (me.role !== "merchant" && me.role !== "admin") return notify("حسابك ليس حساب صاحب محل — أنشئ حساب صاحب محل من صفحة الدخول", "err");
    const name = document.getElementById("srName").value.trim();
    if (!name) return notify("اكتب اسم المحل", "err");
    const { data, error } = await db.from("stores").insert({
      owner_id: me.id, name,
      category: document.getElementById("srCat").value.trim() || "عام",
      area: document.getElementById("srArea").value.trim() || null,
      phone: document.getElementById("srPhone").value.trim() || null
    }).select().single();
    if (error) return notify(error.message, "err");
    notify("تم حفظ المحل وإنشاء قسمه", "ok");
    await loadAll(); renderAll();
    openStoreDetail(data.id);
  }

  async function merchantAddProduct() {
    if (!me) { notify("سجّل الدخول أولاً", "err"); return openView("auth"); }
    const storeId = document.getElementById("mStoreSel").value;
    if (!storeId) return notify("أنشئ محلك أولاً من صفحة تسجيل محل", "err");
    const name = document.getElementById("mpName").value.trim();
    const price = Number(document.getElementById("mpPrice").value);
    if (!name || !price || price <= 0) return notify("أكمل الاسم والسعر", "err");
    const qty = Number(document.getElementById("mpStock").value) || 0;
    let imageUrl = null;
    const file = document.getElementById("mpImage").files?.[0];
    if (file) {
      try { imageUrl = await uploadImage(file, storeId); }
      catch (e) { notify("تعذر رفع الصورة: " + e.message, "err"); }
    }
    const { data: created, error } = await db.from("products").insert({
      store_id: storeId, name,
      category: document.getElementById("mpCat").value.trim() || null,
      size: document.getElementById("mpSize").value,
      price_piasters: Math.round(price * 100),
      spec: null, image_url: imageUrl
    }).select("id").single();
    if (error) return notify(error.message, "err");
    if (qty > 0) await db.rpc("restock_product", { p_product_id: created.id, p_quantity: qty });
    document.getElementById("mpName").value = "";
    document.getElementById("mpPrice").value = "";
    document.getElementById("mpImage").value = "";
    draftProductImage = "";
    const box = document.getElementById("mpImagePreview"); if (box) { box.innerHTML = ""; box.style.display = "none"; }
    notify("تمت إضافة المنتج", "ok");
    await loadAll(); renderAll();
  }

  async function uploadImage(file, storeId) {
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
    const path = `${me.id}/${storeId}/${Date.now()}.${ext}`;
    const { error } = await db.storage.from("product-images").upload(path, file, { upsert: false, contentType: file.type });
    if (error) throw error;
    return db.storage.from("product-images").getPublicUrl(path).data.publicUrl;
  }

  async function registerDriver() {
    if (!me) { notify("سجّل الدخول أولاً", "err"); return openView("auth"); }
    if (me.role !== "driver" && me.role !== "admin") return notify("حسابك ليس حساب صاحب مكنة", "err");
    const name = document.getElementById("drName").value.trim();
    if (!name) return notify("اكتب اسم السائق", "err");
    const areas = (document.getElementById("drZones").value || "").split(/[,،]/).map(x => x.trim()).filter(Boolean);
    if (!areas.length) return notify("اكتب منطقة واحدة على الأقل — بدونها لن تصلك طلبات", "err");
    const { error } = await db.from("drivers").upsert({
      user_id: me.id,
      vehicle_type: document.getElementById("drType").value,
      zones: areas.join(", "),
      areas: areas,
      phone: document.getElementById("drPhone").value.trim() || null
    }, { onConflict: "user_id" });
    if (error) return notify(error.message, "err");
    notify("تم حفظ بيانات المكنة", "ok");
    await loadAll(); renderAll(); openView("driver-portal");
  }

  function saveAddress() {
    state.address = { area: document.getElementById("addrArea").value.trim(), line: document.getElementById("addrLine").value.trim() };
    localStorage.setItem("talabatk_address", JSON.stringify(state.address));
    notify("تم حفظ العنوان", "ok");
  }

  function setRole() {
    notify("الدور محدد من نوع الحساب وقت التسجيل ولا يُغيَّر من المتصفح", "err");
  }
  async function saveAccount() {
    if (!me) return notify("سجّل الدخول أولاً", "err");
    const { error } = await db.from("profiles").update({
      full_name: document.getElementById("accName").value.trim(),
      phone: document.getElementById("accContact").value.trim()
    }).eq("id", me.id);
    if (error) return notify(error.message, "err");
    notify("تم حفظ الملف", "ok");
    await refreshMe(); renderAll();
  }
  function clearNotifications() { state.notifications = []; commit(); }
  async function submitComplaint() {
    if (!me) { notify("سجّل الدخول أولاً", "err"); return openView("auth"); }
    const body = document.getElementById("cmpText").value.trim();
    if (!body) return notify("اكتب تفاصيل البلاغ", "err");
    const orderId = document.getElementById("cmpOrder").value;
    if (!orderId) return notify("اختر الطلب المرتبط بالبلاغ", "err");
    const { error } = await db.from("complaints").insert({
      author_id: me.id, order_id: orderId,
      type: document.getElementById("cmpType").value, body
    });
    if (error) return notify(error.message, "err");
    document.getElementById("cmpText").value = "";
    notify("تم إرسال البلاغ", "ok");
    await loadAll(); renderAll();
  }

  function clearDemoData() { notify("لا توجد بيانات تجريبية — كل شيء من قاعدة البيانات", "ok"); }

  function restoreDemoData() { notify("لا توجد بيانات تجريبية — كل شيء من قاعدة البيانات", "ok"); }

  function renderAdminCommissions() {
    const box = document.getElementById("adminCommissions");
    if (!box) return;
    if (!me || me.role !== "admin") { box.innerHTML = ""; return; }
    box.innerHTML = state.stores.map(s => `
      <div class="prod-row">
        <div>
          <strong>${s.name}</strong>
          <div class="muted">العمولة الحالية: ${rateLabel(s.id)}</div>
        </div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <input id="rate_${s.id}" type="number" min="0" max="50" step="0.5" value="${ratePct(s.id)}" style="width:90px;">
          <span class="muted">٪</span>
          <button class="btn sm" onclick="saveStoreRate('${s.id}')">حفظ العمولة</button>
        </div>
      </div>`).join("") || emptyState("لا توجد محلات", "سجّل محل الأول.", "", "");
  }

  async function saveStoreRate(storeId) {
    if (!me || me.role !== "admin") return notify("تعديل العمولة للإدارة فقط", "err");
    const el = document.getElementById("rate_" + storeId);
    const pct = el ? Number(el.value) : NaN;
    if (!isFinite(pct) || pct < 0 || pct > 50) return notify("النسبة لازم تكون بين ٠ و٥٠", "err");
    const { error } = await db.rpc("set_store_commission", { p_store_id: storeId, p_rate: pct / 100 });
    if (error) return notify(error.message || "تعذر حفظ العمولة", "err");
    await loadAll(); renderAll();
    notify("تم تحديث عمولة المحل لـ " + arNum(pct) + "٪ — الطلبات الجديدة هتتحسب بالنسبة دي", "ok");
  }

  document.addEventListener("DOMContentLoaded", boot);

  /* ======================= طبقة قاعدة البيانات ======================= */
  async function refreshMe() {
    if (!session) { me = null; return; }
    const { data } = await db.from("profiles").select("id,full_name,phone,role").eq("id", session.user.id).maybeSingle();
    me = data || { id: session.user.id, full_name: session.user.email, role: "customer", phone: null };
    state.role = ROLE_LABEL[me.role] || "عميل";
    state.account = { name: me.full_name || "", contact: me.phone || session.user.email || "" };
  }

  async function loadAll() {
    const { data: st } = await db.from("stores").select("id,owner_id,name,category,area,phone,image_url,is_active").order("created_at", { ascending: false });
    state.stores = (st || []).map(x => ({ id: x.id, ownerId: x.owner_id, name: x.name, cat: x.category || "عام", area: x.area || "غير محدد", phone: x.phone || "", isDemo: false }));
    const { data: pr } = await db.from("products").select("id,store_id,name,category,size,price_piasters,discount_percent,stock,image_url,spec,is_active,deleted_at").order("created_at", { ascending: false });
    state.products = (pr || []).filter(p => p.is_active && !p.deleted_at).map(p => ({ id: p.id, storeId: p.store_id, name: p.name, cat: p.category || "عام", size: p.size, price: p.price_piasters / 100, stock: p.stock, spec: p.spec || "", imageUrl: p.image_url || "", discount: p.discount_percent || 0 }));
    myStore = me ? (state.stores.find(x => x.ownerId === me.id) || null) : null;
    state.rates = {};
    { const { data: scs } = await db.from("store_commissions").select("store_id,rate");
      (scs || []).forEach(r => { state.rates[r.store_id] = Number(r.rate); }); }
    if (me) {
      const { data: favs } = await db.from("favorites").select("product_id");
      state.favorites = (favs || []).map(f => f.product_id);
      const { data: ords } = await db.from("orders").select("id,order_number,status,customer_name,customer_phone,vehicle_type,total_piasters,created_at,store_id,delivery_mode,self_delivery_available,order_items(name_snapshot,quantity)").order("created_at", { ascending: false }).limit(100);
      state.orders = (ords || []).map(o => ({ id: o.order_number, uuid: o.id, status: STATUS_LABEL[o.status] || o.status, name: o.customer_name || "", phone: o.customer_phone || "", vehicle: o.vehicle_type || "", total: o.total_piasters / 100, storeId: o.store_id, mode: o.delivery_mode || "platform", selfAvail: !!o.self_delivery_available, items: (o.order_items || []).map(i => ({ name: i.name_snapshot, qty: i.quantity })) }));
      const { data: cmp } = await db.from("complaints").select("id,type,body,status,created_at").order("created_at", { ascending: false }).limit(50);
      state.complaints = (cmp || []).map(c => ({ type: c.type, text: c.body, status: c.status }));
      if (me.role === "admin") {
        const { data: drv } = await db.from("drivers").select("id,user_id,vehicle_type,areas");
        state.drivers = (drv || []).map(d => ({ id: d.user_id, vehicle: d.vehicle_type, areas: d.areas || [] }));
      } else state.drivers = [];
      if (me.role === "driver") {
        const { data: dr } = await db.from("drivers").select("id,vehicle_type,areas,zones,is_available").eq("user_id", me.id).maybeSingle();
        myDriver = dr || null;
      } else myDriver = null;
    } else { state.favorites = []; state.orders = []; state.complaints = []; myDriver = null; }
  }

  function renderAuthChip() {
    const chip = document.getElementById("authChip");
    if (!chip) return;
    if (me) { chip.textContent = (me.full_name || "حسابي") + " · " + (ROLE_LABEL[me.role] || me.role); chip.onclick = () => openView("account"); }
    else { chip.textContent = "دخول / حساب جديد"; chip.onclick = () => openView("auth"); }
  }

  function setAuthMode(mode) {
    authMode = mode;
    document.getElementById("tabSignin").classList.toggle("active", mode === "signin");
    document.getElementById("tabSignup").classList.toggle("active", mode === "signup");
    document.getElementById("signupFields").style.display = mode === "signup" ? "block" : "none";
    document.getElementById("authSubmit").textContent = mode === "signup" ? "إنشاء الحساب" : "دخول";
    document.getElementById("authTitle").textContent = mode === "signup" ? "إنشاء حساب جديد" : "تسجيل الدخول";
    document.getElementById("authHint").textContent = mode === "signup"
      ? "اختر نوع حسابك من البداية: عميل، صاحب محل، أو صاحب مكنة. الدور يُسجَّل على الخادم."
      : "سجّل الدخول للطلب أو إدارة محلك أو توصيل الطلبات.";
  }

  async function submitAuth() {
    const email = document.getElementById("authEmail").value.trim();
    const pass = document.getElementById("authPass").value;
    if (!email || !pass) return notify("أدخل البريد وكلمة المرور", "err");
    if (pass.length < 6) return notify("كلمة المرور 6 أحرف على الأقل", "err");
    if (authMode === "signup") {
      const name = document.getElementById("authName").value.trim();
      const phone = document.getElementById("authPhone").value.trim();
      const role = document.getElementById("authRole").value;
      if (!name) return notify("اكتب اسمك", "err");
      const { error } = await db.auth.signUp({ email, password: pass, options: { data: { full_name: name, phone: phone, role: role } } });
      if (error) {
        const m = /database error saving new user|rate limit/i.test(error.message || "")
          ? "تم بلوغ حد إنشاء الحسابات مؤقتاً (10 حسابات كل 10 دقائق). جرّب بعد دقائق قليلة."
          : error.message;
        return notify(m, "err");
      }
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
    const email = document.getElementById("authEmail").value.trim();
    if (!email) return notify("اكتب بريدك أولاً لإرسال رابط الاستعادة", "err");
    const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    if (error) return notify(error.message, "err");
    notify("تم إرسال رابط استعادة كلمة المرور إلى بريدك", "ok");
  }

  async function saveNewPassword() {
    const p = document.getElementById("newPass").value;
    if (p.length < 6) return notify("كلمة المرور 6 أحرف على الأقل", "err");
    const { error } = await db.auth.updateUser({ password: p });
    if (error) return notify(error.message, "err");
    notify("تم تحديث كلمة المرور", "ok");
    document.getElementById("recoveryCard").style.display = "none";
    openView("home");
  }

  async function signOut() {
    await db.auth.signOut();
    session = null; me = null; myStore = null; myDriver = null;
    state.orders = []; state.complaints = []; state.favorites = [];
    notify("تم تسجيل الخروج", "ok");
    await loadAll(); renderAll(); openView("home");
  }

  async function afterAuth() {
    const { data } = await db.auth.getSession();
    session = data.session;
    await refreshMe();
    await loadAll();
    subscribeRealtime();
    renderAll();
  }

  function subscribeRealtime() {
    if (realtimeChannel) { db.removeChannel(realtimeChannel); realtimeChannel = null; }
    if (!me) return;
    realtimeChannel = db.channel("orders-live").on("postgres_changes", { event: "*", schema: "public", table: "orders" }, async payload => {
      const row = payload.new || {};
      const mine = me.role === "merchant" && myStore && row.store_id === myStore.id;
      await loadAll(); renderAll();
      if (payload.eventType === "INSERT" && mine) {
        state.notifications.unshift({ id: Date.now(), text: "طلب جديد " + (row.order_number || ""), time: "الآن" });
        notify("طلب جديد وصل محلك: " + (row.order_number || ""), "ok");
        renderAll();
      }
    }).subscribe();
  }

  async function boot() {
    setAuthMode("signin");
    const { data } = await db.auth.getSession();
    session = data.session;
    await refreshMe();
    await loadAll();
    if (me) subscribeRealtime();
    db.auth.onAuthStateChange(async (event, s) => {
      if (event === "PASSWORD_RECOVERY") {
        openView("auth");
        document.getElementById("recoveryCard").style.display = "block";
        notify("أدخل كلمة المرور الجديدة", "ok");
      }
      if (event === "SIGNED_OUT") { session = null; me = null; await loadAll(); renderAll(); }
    });
    document.getElementById("addrArea").value = state.address.area || "";
    document.getElementById("addrLine").value = state.address.line || "";
    renderAuthChip();
    renderAll();
  }

  const _renderAllBase = renderAll;
  renderAll = function () {
    _renderAllBase();
    renderAuthChip();
    const _ae = document.getElementById("accEmail"); if (_ae) _ae.textContent = session ? session.user.email : "غير مسجّل الدخول";
    const _ar = document.getElementById("accRole"); if (_ar) _ar.textContent = me ? (ROLE_LABEL[me.role] || me.role) : "-";
    if (me && me.id !== lastFormUser) {
      lastFormUser = me.id;
      const n = document.getElementById("oName"), p = document.getElementById("oPhone");
      if (n) n.value = me.full_name || "";
      if (p) p.value = me.phone || "";
    }
    if (!me) lastFormUser = null;
    const co = document.getElementById("cmpOrder");
    if (co) co.innerHTML = state.orders.map(o => `<option value="${o.uuid}">${o.id}</option>`).join("") || `<option value="">لا توجد طلبات لك</option>`;
    const dp = document.getElementById("driverProfileBox");
    if (dp) dp.innerHTML = myDriver
      ? `<div class="prod-row"><div><strong>${myDriver.vehicle_type}</strong><div class="muted">مناطق التوصيل: ${(myDriver.areas || []).join("، ") || "غير محددة — لن تصلك طلبات"}</div></div></div>`
      : "";
  };

  async function takeSelfDelivery(code) {
    if (!me) return notify("سجّل الدخول أولاً", "err");
    const o = state.orders.find(x => x.id === code);
    if (!o) return notify("الطلب غير موجود", "err");
    const r1 = await db.rpc("set_order_delivery_mode", { p_order_id: o.uuid, p_mode: "merchant" });
    if (r1.error) return notify(r1.error.message || "تعذر تفعيل توصيل المحل", "err");
    const r2 = await db.rpc("set_order_status", { p_order_id: o.uuid, p_status: "preparing" });
    if (r2.error) notify(r2.error.message, "err");
    await loadAll(); renderAll();
    notify(`الطلب بقى «توصيل المحل» — الـ٢٠ ج.م توصيل ليك، وعمولة المنصة ${rateLabel(o.storeId)} على البضاعة فقط`, "ok");
  }

  async function merchantStartDelivery(code) {
    const o = state.orders.find(x => x.id === code);
    if (!o) return notify("الطلب غير موجود", "err");
    const { error } = await db.rpc("set_order_status", { p_order_id: o.uuid, p_status: "out_for_delivery" });
    if (error) return notify(error.message, "err");
    await loadAll(); renderAll();
    notify("الطلب خرج للتوصيل مع المحل", "ok");
  }

  document.addEventListener("DOMContentLoaded", boot);
