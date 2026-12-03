
let cur = null;
let chatTimer = null;
let chatUser = null;

document.documentElement.lang = "ar";
document.documentElement.dir = "rtl";

const root = document.createElement("div");
document.body.replaceChildren(root);

function e(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[c]);
}

function safeImage(value) {
    const url = String(value || "");
    return /^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/i
        .test(url) ? e(url) : "";
}

function avatar(user) {
    const image = safeImage(user.avatar);

    return image
        ? `<img class="avatar" src="${image}">`
        : `<span class="avatar placeholder">👤</span>`;
}

async function api(url, method = "GET", data = null) {
    const options = {
        method,
        credentials: "same-origin",
        headers: {
            "Content-Type": "application/json"
        }
    };

    if (data !== null) {
        options.body = JSON.stringify(data);
    }

    const response = await fetch(url, options);
    const result = await response.json();

    if (!response.ok || !result.success) {
        throw new Error(result.message || "حدث خطأ");
    }

    return result;
}

async function action(fn) {
    try {
        await fn();
    } catch (err) {
        alert(err.message);
    }
}

function formData(id) {

    const form = document.getElementById(id);

    const data = Object.fromEntries(
        new FormData(form)
    );

    if (id === "registerForm") {

        data.accept_terms =
            form.querySelector(
                '[name="accept_terms"]'
            )?.checked === true;
    }

    return data;
}

function admin() {
    return cur?.role === "super_admin";
}

function client() {
    return !!cur && !admin() &&
        ["client", "both"].includes(cur.account_type);
}

function freelancer() {
    return !!cur && !admin() &&
        ["freelancer", "both"].includes(cur.account_type);
}

function accountLabel(type) {
    return ({
        admin: "المدير العام",
        freelancer: "مستقل",
        client: "صاحب مشاريع",
        both: "مستقل وصاحب مشاريع"
    })[type] || type;
}

function statusLabel(status) {
    return ({
        open: "مفتوح",
        in_progress: "قيد التنفيذ",
        delivered: "تم التسليم",
        completed: "مكتمل",
        pending: "قيد الانتظار",
        accepted: "مقبول",
        rejected: "مرفوض"
    })[status] || status;
}

function stopChat() {
    clearInterval(chatTimer);
    chatTimer = null;
    chatUser = null;
}

// الواجهة الرئيسية

function layout(content) {
    root.innerHTML = `
        <header class="topbar">
            <div class="brand"
                 onclick="navigate('projects')">
                KananWork
            </div>

            <nav>
                <button onclick="navigate('projects')">
                    المشاريع
                </button>

                <button onclick="navigate('services')">
                    الخدمات
                </button>

                <button onclick="navigate('users')">
                    المستقلون
                </button>

                ${cur ? `
                    <div class="header-icons">

                    <button class="icon-button"
                      title="الرسائل"
                      onclick="navigate('messages')">
                     ✉
                   </button>

                  <button class="icon-button"
                   title="الإشعارات"
                   onclick="navigate('notifications')">
                   🔔
                  <span id="notificationCount"></span>
                 </button>

                 </div>

                    <button onclick="openProfile(${cur.id})">
                        حسابي
                    </button>

                    ${admin() ? `
                        <button onclick="navigate('admin')">
                             الإدارة
                        </button>
                    ` : ""}

                    <button onclick="logout()">
                        تسجيل الخروج
                    </button>
                ` : `
                    <button onclick="navigate('login')">
                        تسجيل الدخول
                    </button>

                    <button onclick="navigate('register')">
                        حساب جديد
                    </button>
                `}
            </nav>
        </header>

        <main class="container">
            ${content}
        </main>

        <footer>
            KananWork © ${new Date().getFullYear()}
            — منصة العمل الحر
        </footer>
    `;
}

async function navigate(page) {
    sessionStorage.setItem("kw_current_page", page);
    stopChat();

    layout("<p>جاري التحميل...</p>");

    await action(async () => {
        switch (page) {
            case "projects":
                await showProjects();
                break;

            case "services":
                await showServices();
                break;

            case "users":
                await showUsers();
                break;

            case "login":
                showLogin();
                break;

            case "register":
                showRegister();
                break;

            case "newProject":
                showNewProject();
                break;

            case "newService":
                showNewService();
                break;

            case "messages":
                await showConversations();
                break;

            case "notifications":
                await showNotifications();
                break;

            case "editProfile":
                showEditProfile();
                break;

            case "admin":
                await showAdmin();
                break;

            default:
                await showProjects();
        }
    });
}

// تسجيل الدخول

function showLogin() {
    layout(`
        <div class="auth card">
            <h2>تسجيل الدخول</h2>

            <form id="loginForm"
                  onsubmit="login(event)">

                <label>اسم المستخدم</label>
                <input name="username" required>

                <label>كلمة المرور</label>
                <input name="password"
                       type="password" required>

                <button class="primary">
                    تسجيل الدخول
                </button>
            </form>

            <button onclick="navigate('register')">
                إنشاء حساب جديد
            </button>
        </div>
    `);
}

async function login(event) {
    event.preventDefault();

    await action(async () => {
        const data = await api(
            "/api/login",
            "POST",
            formData("loginForm")
        );

        cur = data.user;

        await navigate("projects");
    });
}

// إنشاء حساب

function showRegister() {
    layout(`
        <div class="auth card">
            <h2>إنشاء حساب جديد</h2>

            <form id="registerForm"
                  onsubmit="register(event)">

                <label>الاسم الكامل</label>
                <input name="name" required>

                <label>اسم المستخدم</label>
                <input name="username" required>

                <label>البريد الإلكتروني</label>
                <input name="email"
                       type="email" required>

                <label>كلمة المرور</label>
                <input name="password"
                       type="password"
                       minlength="8" required>

                <small>
                    8 أحرف على الأقل،
                    حرف كبير وحرف صغير ورقم.
                </small>

                <label>نوع الحساب</label>

                <select name="account_type" required>
                    <option value="">
                        اختر نوع الحساب
                    </option>

                    <option value="freelancer">
                        مستقل - أريد العمل
                    </option>

                    <option value="client">
                        صاحب مشاريع - أريد التوظيف
                    </option>

                    <option value="both">
                        مستقل وصاحب مشاريع
                    </option>
                </select>

                <label>الدولة</label>
                <input name="country">

                <label>المدينة</label>
                <input name="city">

                <label>واتساب</label>
                <input name="whatsapp" type="tel">

                <label>تاريخ الميلاد</label>
                <input name="dob" type="date">

                <button class="primary">
                    إنشاء الحساب
                </button>
            </form>
        </div>
    `);
}

async function register(event) {
    event.preventDefault();

    await action(async () => {
        const data = await api(
            "/api/register",
            "POST",
            formData("registerForm")
        );

        cur = data.user;

        await navigate("editProfile");
    });
}

async function logout() {
    await action(async () => {
        await api("/api/logout", "POST");

        cur = null;

        await navigate("login");
    });
}

// صاحب المنشور

function ownerCard(item) {
    return `
        <div class="person"
             onclick="openProfile(${Number(item.owner_id)})">

            ${avatar({avatar: item.owner_avatar})}

            <div>
                <strong>${e(item.owner_name)}</strong>
                <small>@${e(item.owner_username)}</small>
            </div>
        </div>
    `;
}

// عرض المشاريع

async function showProjects(query = "") {
    const data = await api(
        "/api/projects?q=" + encodeURIComponent(query)
    );

    layout(`
        <section class="hero">
            <h1>اعثر على مشروعك القادم</h1>

            <p>
                تواصل مع أصحاب المشاريع
                واعرض مهاراتك وخبراتك.
            </p>
        </section>

        <div class="sectionHeader">
            <h2>المشاريع</h2>

            ${client() ? `
                <button class="primary"
                        onclick="navigate('newProject')">
                    + أضف مشروعاً
                </button>
            ` : ""}
        </div>

        <form class="search"
              onsubmit="searchProjects(event)">

            <input id="projectSearch"
                   value="${e(query)}"
                   placeholder="ابحث عن مشروع...">

            <button class="primary">بحث</button>
        </form>

        ${data.projects.map(projectCard).join("") ||
            '<div class="card">لا توجد مشاريع حالياً.</div>'}
    `);
}

function searchProjects(event) {
    event.preventDefault();

    action(() => showProjects(
        document.getElementById("projectSearch").value
    ));
}

function projectCard(p) {
    return `
        <article class="card project">

            ${ownerCard(p)}

            <h2 class="clickable"
                onclick="openProject(${p.id})">
                ${e(p.title)}
            </h2>

            <p>${e(p.description)}</p>

            <div class="meta">
                <span>
                    💵 $${e(p.budget_min)}
                    - $${e(p.budget_max)}
                </span>

                <span>
                    🕒 ${e(p.duration)} أيام
                </span>

                <span>
                    👥 ${e(p.offers_count || 0)} عروض
                </span>

                <span class="badge">
                    ${e(statusLabel(p.status))}
                </span>
            </div>

            <button class="primary"
                    onclick="openProject(${p.id})">
                عرض التفاصيل
            </button>

${p.status === "open" &&
    (!cur || (freelancer() &&
    Number(cur.id) !== Number(p.owner_id))) ? `

    <button class="primary"
            onclick="kwAddOffer(${Number(p.id)})">
        ＋ ${({
            ar: "إضافة عرض",
            en: "Submit Offer",
            fr: "Faire une offre",
            tr: "Teklif Ver",
            es: "Enviar oferta"
        })[AK.lang] || "إضافة عرض"}
    </button>

` : ""}

            ${p.can_edit && p.status === "open" ? `
                <button onclick="editProject(${p.id})">
                    تعديل
                </button>

                <button class="danger"
                        onclick="deleteProject(${p.id})">
                    حذف
                </button>
            ` : ""}
        </article>
    `;
}

// إضافة مشروع

function showNewProject() {
    if (!client()) return navigate("login");

    layout(`
        <div class="card">
            <h2>أضف مشروعاً جديداً</h2>

            <form id="projectForm"
                  onsubmit="createProject(event)">

                <label>عنوان المشروع</label>
                <input name="title" required>

                <label>تفاصيل المشروع</label>
                <textarea name="description"
                          rows="7" required></textarea>

                <label>التصنيف</label>

                <select name="category">
                    <option>برمجة وتطوير</option>
                    <option>تصميم</option>
                    <option>كتابة وترجمة</option>
                    <option>تسويق</option>
                    <option>إدخال بيانات</option>
                    <option>أخرى</option>
                </select>

                <label>المهارات المطلوبة</label>
                <input name="skills">

                <label>الحد الأدنى للميزانية بالدولار</label>
                <input name="budget_min"
                       type="number" min="1" required>

                <label>الحد الأعلى للميزانية بالدولار</label>
                <input name="budget_max"
                       type="number" min="1" required>

                <label>مدة التنفيذ بالأيام</label>
                <input name="duration"
                       type="number" min="1" required>

                <button class="primary">
                    نشر المشروع
                </button>
            </form>
        </div>
    `);
}

async function createProject(event) {
    event.preventDefault();

    await action(async () => {
        const data = await api(
            "/api/projects",
            "POST",
            formData("projectForm")
        );

        await openProject(data.id);
    });
}

// تفاصيل المشروع والعروض

async function openProject(id) {
    stopChat();

    await action(async () => {
        const [data, offersData] = await Promise.all([
            api("/api/projects/" + id),
            api("/api/projects/" + id + "/offers")
        ]);

        const p = data.project;
        const offers = offersData.offers;

        const canOffer = cur && !admin() &&
            ["freelancer", "both"].includes(cur.account_type) &&
            cur.id !== p.owner_id &&
            p.status === "open" &&
            !offers.some(o => o.user_id === cur.id);

        layout(`
<div class="kw-offer-layout">

    <section class="card kw-project-details">

        ${ownerCard(p)}

        <h2>${e(p.title)}</h2>

        <h3>وصف المشروع</h3>

        <p class="kw-project-description">
            ${e(p.description)}
        </p>

        <div class="kw-project-meta">

            <div>
                <span>الميزانية</span>
                <strong>
                    $${e(p.budget_min)} - $${e(p.budget_max)}
                </strong>
            </div>

            <div>
                <span>مدة التنفيذ</span>
                <strong>${e(p.duration)} أيام</strong>
            </div>

            <div>
                <span>عدد العروض</span>
                <strong>${offers.length}</strong>
            </div>

            <div>
                <span>حالة المشروع</span>
                <strong>${e(statusLabel(p.status))}</strong>
            </div>

        </div>

        <h3>المهارات المطلوبة</h3>

        <p>${e(p.skills || "غير محددة")}</p>

        ${p.status === "open" && (!cur || canOffer) ? `
            <button class="primary kw-small-offer"
                    onclick="kwAddOffer(${Number(p.id)})">
                ＋ أضف عرضك
            </button>
        ` : ""}

    </section>

    <section id="kwOfferPanel"></section>

</div>

            <div class="card">
                <h3>المهارات المطلوبة</h3>
                <p>${e(p.skills || "غير محددة")}</p>
            </div>

            ${canOffer ? `
                <div class="card" id="kwOfferCard" hidden>
                    <h2>أضف عرضك</h2>

                    <form id="offerForm"
                          onsubmit="createOffer(event, ${id})">

                        <label>قيمة العرض بالدولار</label>
                        <input name="price"
                               type="number"
                               min="1"
                               step="0.01" required>

                        <label>مدة التنفيذ بالأيام</label>
                        <input name="duration"
                               type="number"
                               min="1" required>

                        <label>تفاصيل العرض</label>
                        <textarea name="description"
                                  required></textarea>
                                  <label>إرفاق صورة (اختياري)</label>

<input type="file"
       id="kwOfferImage"
       accept="image/png,image/jpeg,image/webp"
       onchange="kwPreviewOfferImage(this)">

<img id="kwOfferPreview"
     class="kw-offer-preview"
     hidden>

<small>الحد الأقصى للصورة 1.4 MB</small>

<label>رابط أعمال سابقة (اختياري)</label>

<input type="url"
       name="link"
       maxlength="2000"
       placeholder="https://example.com">

                        <button class="primary">
                            إرسال العرض
                        </button>
                    </form>
                </div>
            ` : ""}

            <h2>العروض المقدمة (${offers.length})</h2>

            ${offers.map(o => `
                <div class="card">

                    <div class="person"
                         onclick="openProfile(${o.user_id})">

                        ${avatar(o)}

                        <div>
                            <strong>${e(o.user_name)}</strong>
                            <small>@${e(o.username)}</small>
                        </div>
                    </div>

                    <p>${e(o.description)}</p>
${safeImage(o.image) ? `
    <img class="kw-offer-preview"
         src="${safeImage(o.image)}"
         alt="صورة مرفقة بالعرض"
         loading="lazy">
` : ""}

${String(o.link || "").startsWith("https://") ? `
    <a href="${e(o.link)}"
       target="_blank"
       rel="noopener noreferrer">
        🔗 مشاهدة الأعمال المرفقة
    </a>
` : ""}                    

                    <div class="meta">
                        <span>$${e(o.price)}</span>
                        <span>${e(o.duration)} أيام</span>
                        <span>${e(statusLabel(o.status))}</span>
                    </div>

                    ${cur && cur.id !== o.user_id ? `
                        <button onclick="openChat(${o.user_id})">
                            مراسلة المستقل
                        </button>
                    ` : ""}

                    ${cur?.id === p.owner_id &&
                       p.status === "open" ? `
                        <button class="primary"
                                onclick="acceptOffer(${o.id}, ${id})">
                            قبول العرض
                        </button>
                    ` : ""}
                </div>
            `).join("")}

            ${cur?.id === p.freelancer_id &&
               p.status === "in_progress" ? `
                <button class="primary"
                        onclick="updateProjectStatus(${id}, 'deliver')">
                    تسليم المشروع
                </button>
            ` : ""}

            ${cur?.id === p.owner_id &&
               p.status === "delivered" ? `
                <button class="primary"
                        onclick="updateProjectStatus(${id}, 'complete')">
                    استلام المشروع
                </button>
            ` : ""}

            ${p.status === "completed" && cur &&
               [p.owner_id, p.freelancer_id].includes(cur.id) ? `
                <div class="card">
                    <h3>أضف تقييمك</h3>

                    <form id="reviewForm"
                          onsubmit="reviewProject(event, ${id})">

                        <select name="rating">
                            <option value="5">★★★★★ ممتاز</option>
                            <option value="4">★★★★ جيد جداً</option>
                            <option value="3">★★★ جيد</option>
                            <option value="2">★★ ضعيف</option>
                            <option value="1">★ سيئ</option>
                        </select>

                        <textarea name="comment"
                                  placeholder="اكتب تقييمك"></textarea>

                        <button class="primary">
                            حفظ التقييم
                        </button>
                    </form>
                </div>
            ` : ""}
        `);
    });
}

const kwOfferObserver = new MutationObserver(() => {

    const panel = document.getElementById("kwOfferPanel");

    const card = document.getElementById("kwOfferCard");

    if (panel && card && card.parentElement !== panel) {
        panel.appendChild(card);
    }

});

kwOfferObserver.observe(root, {
    childList: true,
    subtree: true
});

async function createOffer(event, id) {

    event.preventDefault();

    const form = document.getElementById("offerForm");
    const button = form.querySelector("button.primary");

    if (button.disabled) return;

    button.disabled = true;

    try {

        const data = formData("offerForm");

        data.image = await readImage("kwOfferImage");

        await api(
            `/api/projects/${id}/offers`,
            "POST",
            data
        );

        akToast("تم إرسال عرضك بنجاح");

        await openProject(id);

    } catch (error) {

        akToast(error.message, true);

    } finally {

        button.disabled = false;
    }
}

async function acceptOffer(offerId, projectId) {
    if (!confirm("هل تريد قبول هذا العرض؟")) return;

    await action(async () => {
        await api(
            `/api/offers/${offerId}/accept`,
            "POST"
        );

        await openProject(projectId);
    });
}

async function updateProjectStatus(id, status) {
    if (!confirm("هل أنت متأكد؟")) return;

    await action(async () => {
        await api(
            `/api/projects/${id}/status`,
            "POST",
            {action: status}
        );

        await openProject(id);
    });
}

async function reviewProject(event, id) {
    event.preventDefault();

    await action(async () => {
        const data = formData("reviewForm");
        data.rating = Number(data.rating);

        await api(
            `/api/projects/${id}/review`,
            "POST",
            data
        );

        alert("تم حفظ التقييم");
    });
}

async function editProject(id) {
    await action(async () => {
        const data = await api(`/api/projects/${id}`);

        const title = prompt(
            "عنوان المشروع",
            data.project.title
        );

        if (title === null) return;

        const description = prompt(
            "تفاصيل المشروع",
            data.project.description
        );

        if (description === null) return;

        await api(`/api/projects/${id}`, "PUT", {
            title,
            description
        });

        await openProject(id);
    });
}

async function deleteProject(id) {
    if (!confirm("هل تريد حذف المشروع؟")) return;

    await action(async () => {
        await api(`/api/projects/${id}`, "DELETE");
        await navigate("projects");
    });
}

// الخدمات

async function showServices() {
    const data = await api("/api/services");

    layout(`
        <div class="sectionHeader">
            <h2>الخدمات الجاهزة</h2>

            ${freelancer() ? `
                <button class="primary"
                        onclick="navigate('newService')">
                    + أضف خدمة
                </button>
            ` : ""}
        </div>

        <div class="serviceGrid">
            ${data.services.map(serviceCard).join("") ||
                "<p>لا توجد خدمات حالياً.</p>"}
        </div>
    `);
}

function serviceCard(s) {
    return `
        <div class="card">

            ${safeImage(s.image) ? `
                <img class="serviceImage"
                     src="${safeImage(s.image)}">
            ` : ""}

            ${ownerCard(s)}

            <h3>${e(s.title)}</h3>
            <p>${e(s.description)}</p>

            <div class="meta">
                <span>💵 $${e(s.price)}</span>
                <span>🕒 ${e(s.duration)} أيام</span>
            </div>

            ${cur && cur.id !== s.owner_id ? `
                <button class="primary"
                        onclick="openChat(${s.owner_id})">
                    تواصل مع المستقل
                </button>
            ` : ""}

            ${s.can_edit ? `
                <button onclick="editService(${s.id},
                    this.closest('.card'))">
                    تعديل
                </button>

                <button class="danger"
                        onclick="deleteService(${s.id})">
                    حذف
                </button>
            ` : ""}
        </div>
    `;
}

function showNewService() {
    if (!freelancer()) return navigate("login");

    layout(`
        <div class="card">
            <h2>إضافة خدمة جديدة</h2>

            <form id="serviceForm"
                  onsubmit="createService(event)">

                <label>عنوان الخدمة</label>
                <input name="title" required>

                <label>وصف الخدمة</label>
                <textarea name="description" required></textarea>

                <label>التصنيف</label>
                <input name="category">

                <label>السعر بالدولار</label>
                <input name="price"
                       type="number" min="1" required>

                <label>مدة التنفيذ بالأيام</label>
                <input name="duration"
                       type="number" min="1" required>

                <label>صورة الخدمة</label>
                <input id="serviceImage"
                       type="file"
                       accept="image/png,image/jpeg,image/webp">

                <button class="primary">
                    نشر الخدمة
                </button>
            </form>
        </div>
    `);
}

async function readImage(id) {
    const file = document.getElementById(id)?.files[0];

    if (!file) return "";

    if (!["image/jpeg", "image/png", "image/webp"]
        .includes(file.type)) {
        throw new Error("نوع الصورة غير مدعوم");
    }

    if (file.size > 1400000) {
        throw new Error("اختر صورة أصغر من 1.4 MB");
    }

    return new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;

        reader.readAsDataURL(file);
    });
}

async function createService(event) {
    event.preventDefault();

    await action(async () => {
        const data = formData("serviceForm");

        data.image = await readImage("serviceImage");

        await api("/api/services", "POST", data);

        await navigate("services");
    });
}

async function editService(id, card) {
    await action(async () => {
        const title = prompt(
            "عنوان الخدمة",
            card.querySelector("h3").textContent
        );

        if (title === null) return;

        const description = prompt(
            "وصف الخدمة",
            card.querySelector("p").textContent
        );

        if (description === null) return;

        await api(`/api/services/${id}`, "PUT", {
            title,
            description
        });

        await navigate("services");
    });
}

async function deleteService(id) {
    if (!confirm("هل تريد حذف الخدمة؟")) return;

    await action(async () => {
        await api(`/api/services/${id}`, "DELETE");
        await navigate("services");
    });
}

// البحث عن الأشخاص

async function showUsers(query = "") {
    const data = await api(
        "/api/users?q=" + encodeURIComponent(query)
    );

    layout(`
        <h2>مجتمع KananWork</h2>

        <form class="search"
              onsubmit="searchUsers(event)">

            <input id="userSearch"
                   value="${e(query)}"
                   placeholder="ابحث بالاسم أو المهارات">

            <button class="primary">بحث</button>
        </form>

        <div class="serviceGrid">
            ${data.users.map(u => `
                <div class="card">

                    <div class="person"
                         onclick="openProfile(${u.id})">

                        ${avatar(u)}

                        <div>
                            <strong>${e(u.name)}</strong>
                            <small>@${e(u.username)}</small>
                        </div>
                    </div>

                    <p>${e(accountLabel(u.account_type))}</p>
                    <p>${e(u.skills || "")}</p>
                    <p>${e(u.bio || "")}</p>

                    <button class="primary"
                            onclick="openProfile(${u.id})">
                        الملف الشخصي
                    </button>

                    ${cur && cur.id !== u.id ? `
                        <button onclick="openChat(${u.id})">
                            مراسلة
                        </button>
                    ` : ""}
                </div>
            `).join("")}
        </div>
    `);
}

function searchUsers(event) {
    event.preventDefault();

    action(() => showUsers(
        document.getElementById("userSearch").value
    ));
}

// الملف الشخصي

async function openProfile(id) {
    stopChat();

    await action(async () => {
        const data = await api(`/api/users/${id}`);
        const u = data.user;

        layout(`
            <div class="card profile">

                <div class="cover">
                    ${safeImage(u.cover) ? `
                        <img src="${safeImage(u.cover)}">
                    ` : ""}
                </div>

                <div class="profileInfo">
                    ${avatar(u)}

                    <h1>${e(u.name)}</h1>
                    <p>@${e(u.username)}</p>

                    <span class="badge">
                        ${e(accountLabel(u.account_type))}
                    </span>

                    <p>📍 ${e(u.country)} ${e(u.city)}</p>

                    <p class="stars">
                        ★ ${e(u.rating)} / 5
                    </p>

                    <p>${e(u.followers)} متابع</p>

                    ${cur?.id === id ? `
                        <button class="primary"
                                onclick="navigate('editProfile')">
                            تعديل الملف الشخصي
                        </button>

                        <button onclick="showPortfolioForm()">
                            + إضافة عمل
                        </button>
                    ` : cur ? `
                        <button class="primary"
                                onclick="openChat(${id})">
                            💬 إرسال رسالة
                        </button>

                        <button onclick="followUser(${id})">
                            متابعة / إلغاء المتابعة
                        </button>
                    ` : ""}
                </div>
            </div>

            <div class="card">
                <h2>نبذة عني</h2>

                <p>${e(u.bio || "لم تتم إضافة نبذة بعد.")}</p>

                <h3>المهارات</h3>

                <p>${e(u.skills || "غير محددة")}</p>
            </div>

            <h2>معرض الأعمال</h2>

            <div class="serviceGrid">
                ${data.portfolio.map(p => `
                    <div class="card">

                        ${safeImage(p.image) ? `
                            <img class="serviceImage"
                                 src="${safeImage(p.image)}">
                        ` : ""}

                        <h3>${e(p.title)}</h3>
                        <p>${e(p.description)}</p>

                        ${String(p.link || "").startsWith("https://") ? `
                            <a href="${e(p.link)}"
                               target="_blank"
                               rel="noopener noreferrer">
                                مشاهدة العمل
                            </a>
                        ` : ""}
                    </div>
                `).join("") || "<p>لا توجد أعمال بعد.</p>"}
            </div>

            <h2>المشاريع المنشورة</h2>

            ${data.projects.map(p => `
                <div class="card clickable"
                     onclick="openProject(${p.id})">

                    <h3>${e(p.title)}</h3>
                    <p>${e(p.description)}</p>
                    <span>${e(statusLabel(p.status))}</span>
                </div>
            `).join("") || "<p>لا توجد مشاريع.</p>"}

            <h2>الخدمات</h2>

            ${data.services.map(s => `
                <div class="card">
                    <h3>${e(s.title)}</h3>
                    <p>${e(s.description)}</p>
                    <p>$${e(s.price)}</p>
                </div>
            `).join("") || "<p>لا توجد خدمات.</p>"}

            <h2>التقييمات</h2>

            ${data.reviews.map(r => `
                <div class="card">
                    <strong>${e(r.reviewer_name)}</strong>

                    <p class="stars">
                        ${"★".repeat(Number(r.rating))}
                    </p>

                    <p>${e(r.comment)}</p>
                </div>
            `).join("") || "<p>لا توجد تقييمات بعد.</p>"}
        `);
    });
}

async function followUser(id) {
    await action(async () => {
        await api(`/api/users/${id}/follow`, "POST");
        await openProfile(id);
    });
}

// تعديل الملف الشخصي

function showEditProfile() {
    if (!cur) return navigate("login");

    layout(`
        <div class="card">
            <h2>تعديل الملف الشخصي</h2>

            <form id="profileForm"
                  onsubmit="saveProfile(event)">

                <label>الاسم</label>
                <input name="name"
                       value="${e(cur.name)}" required>

                <label>نبذة عنك</label>
                <textarea name="bio">${e(cur.bio)}</textarea>

                <label>المهارات والخبرات</label>
                <textarea name="skills">${e(cur.skills)}</textarea>

                <label>الدولة</label>
                <input name="country"
                       value="${e(cur.country)}">

                <label>المدينة</label>
                <input name="city"
                       value="${e(cur.city)}">

                <label>الصورة الشخصية</label>

                ${avatar(cur)}

                <input id="avatarFile"
                       type="file"
                       accept="image/png,image/jpeg,image/webp">

                <label>صورة الغلاف</label>

                <input id="coverFile"
                       type="file"
                       accept="image/png,image/jpeg,image/webp">

                <button class="primary">
                    حفظ التعديلات
                </button>
            </form>
        </div>
    `);
}

async function saveProfile(event) {
    event.preventDefault();

    await action(async () => {
        const data = formData("profileForm");

        const image = await readImage("avatarFile");
        const cover = await readImage("coverFile");

        if (image) data.avatar = image;
        if (cover) data.cover = cover;

        const result = await api(
            "/api/profile",
            "PATCH",
            data
        );

        cur = result.user;

        await openProfile(cur.id);
    });
}

// معرض الأعمال

function showPortfolioForm() {
    if (!cur) return navigate("login");

    layout(`
        <div class="card">
            <h2>إضافة عمل جديد</h2>

            <form id="portfolioForm"
                  onsubmit="savePortfolio(event)">

                <label>عنوان العمل</label>
                <input name="title" required>

                <label>الوصف</label>
                <textarea name="description"></textarea>

                <label>رابط العمل</label>
                <input name="link" type="url">

                <label>صورة العمل</label>
                <input id="portfolioImage"
                       type="file"
                       accept="image/png,image/jpeg,image/webp">

                <button class="primary">
                    إضافة العمل
                </button>
            </form>
        </div>
    `);
}

async function savePortfolio(event) {
    event.preventDefault();

    await action(async () => {
        const data = formData("portfolioForm");

        data.image = await readImage("portfolioImage");

        await api("/api/portfolio", "POST", data);

        await openProfile(cur.id);
    });
}

// المحادثات

async function showConversations() {
    if (!cur) return navigate("login");

    const data = await api("/api/conversations");

    layout(`
        <h2>المحادثات</h2>

        ${data.users.map(u => `
            <div class="card person"
                 onclick="openChat(${u.id})">

                ${avatar(u)}

                <div>
                    <strong>${e(u.name)}</strong>
                    <small>@${e(u.username)}</small>
                </div>

                ${u.unread ? `
                    <span class="badge">
                        ${e(u.unread)} رسائل جديدة
                    </span>
                ` : ""}
            </div>
        `).join("") || "<p>لا توجد حسابات أخرى.</p>"}
    `);
}

async function openChat(id) {
    if (!cur) return navigate("login");

    stopChat();

    chatUser = id;

    await action(async () => {
        const data = await api(`/api/messages/${id}`);

        if (chatUser !== id) return;

        layout(`
            <div class="card">

                <div class="person"
                     onclick="openProfile(${id})">

                    ${avatar(data.receiver)}

                    <strong>${e(data.receiver.name)}</strong>
                </div>

                <div id="chatMessages"
                     class="chatMessages"></div>

                <form class="chatForm"
                      onsubmit="sendMessage(event)">

                    <input id="messageInput"
                           placeholder="اكتب رسالة..."
                           maxlength="4000" required>

                    <button class="primary">
                        إرسال
                    </button>
                </form>
            </div>
        `);

        renderMessages(data.messages, true);

        chatTimer = setInterval(refreshChat, 3000);
    });
}

function renderMessages(messages, scroll = false) {
    const box = document.getElementById("chatMessages");

    if (!box || !cur) return;

    const nearBottom =
        box.scrollHeight - box.scrollTop - box.clientHeight < 80;

    box.innerHTML = messages.map(m => `
        <div class="message
            ${m.sender_id === cur.id ? "mine" : "theirs"}">

            <p>${e(m.message)}</p>
            <small>${e(m.created_at)}</small>
        </div>
    `).join("");

    if (scroll || nearBottom) {
        box.scrollTop = box.scrollHeight;
    }
}

async function refreshChat() {
    if (!cur || !chatUser) return;

    const id = chatUser;

    try {
        const data = await api(`/api/messages/${id}`);

        if (chatUser === id) {
            renderMessages(data.messages);
        }
    } catch (err) {
        console.error(err);
    }
}

async function sendMessage(event) {
    event.preventDefault();

    const input = document.getElementById("messageInput");
    const message = input.value.trim();
    const id = chatUser;

    if (!message || !id) return;

    await action(async () => {
        const data = await api(
            `/api/messages/${id}`,
            "POST",
            {message}
        );

        if (chatUser === id) {
            input.value = "";
            renderMessages(data.messages, true);
        }
    });
}

// الإشعارات

async function showNotifications() {
    if (!cur) return navigate("login");

    const data = await api("/api/notifications");

    layout(`
        <div class="sectionHeader">
            <h2>الإشعارات</h2>

            <button onclick="readNotifications()">
                تحديد الكل كمقروء
            </button>
        </div>

        ${data.notifications.map(n => `
            <div class="card">
                <strong>${n.is_read ? "🔔" : "🔵"}</strong>

                ${e(n.message)}

                <small>${e(n.created_at)}</small>
            </div>
        `).join("") || "<p>لا توجد إشعارات.</p>"}
    `);
}

async function readNotifications() {
    await action(async () => {
        await api("/api/notifications", "PATCH");
        await showNotifications();
    });
}

// لوحة المدير

async function showAdmin() {
    if (!admin()) return navigate("projects");

    const data = await api("/api/admin/stats");

    layout(`
        <h1>👑 لوحة تحكم المدير العام</h1>

        <div class="statsGrid">
            ${[
                ["المستخدمون", data.total],
                ["المستقلون", data.freelancers],
                ["أصحاب المشاريع", data.clients],
                ["المشاريع", data.projects],
                ["الخدمات", data.services],
                ["المتصلون", data.online]
            ].map(([name, value]) => `
                <div class="card stat">
                    <h2>${e(value)}</h2>
                    <p>${e(name)}</p>
                </div>
            `).join("")}
        </div>

        <div class="card">
            <h2>إدارة المستخدمين</h2>

            <input placeholder="ابحث عن مستخدم..."
                   oninput="filterAdminUsers(this.value)">

            <div class="tableWrap">
                <table id="adminUsers">

                    <thead>
                        <tr>
                            <th>الاسم</th>
                            <th>المستخدم</th>
                            <th>البريد</th>
                            <th>الدولة</th>
                            <th>واتساب</th>
                            <th>نوع الحساب</th>
                            <th>العمولة</th>
                            <th>الحالة</th>
                            <th>آخر دخول</th>
                            <th>الإدارة</th>
                        </tr>
                    </thead>

                    <tbody>
                        ${data.users.map(u => `
                            <tr>
                                <td>
                                    <button onclick="openProfile(${u.id})">
                                        ${e(u.name)}
                                    </button>
                                </td>

                                <td>${e(u.username)}</td>
                                <td>${e(u.email)}</td>
                                <td>${e(u.country)}</td>
                                <td>${e(u.whatsapp)}</td>
                                <td>${e(accountLabel(u.account_type))}</td>
                                <td>${e(u.commission)}%</td>
                                <td>${u.active ? "نشط" : "موقوف"}</td>
                                <td>${e(u.last_login)}</td>

                                <td>
                                    ${u.account_type !== "admin" ? `
                                        <button onclick="adminAction(${u.id}, 'toggle')">
                                            ${u.active ? "إيقاف" : "تفعيل"}
                                        </button>

                                        <button onclick="adminAction(${u.id}, 'commission')">
                                            العمولة
                                        </button>

                                        <button onclick="adminAction(${u.id}, 'password')">
                                            تغيير كلمة المرور
                                        </button>
                                    ` : "المدير العام"}
                                </td>
                            </tr>
                        `).join("")}
                    </tbody>
                </table>
            </div>
        </div>
    `);
}

function filterAdminUsers(query) {
    document.querySelectorAll("#adminUsers tbody tr")
        .forEach(row => {
            row.hidden = !row.textContent.toLowerCase()
                .includes(query.toLowerCase());
        });
}

async function adminAction(id, type) {
    const data = {action: type};

    if (type === "toggle") {
        if (!confirm("هل تريد تغيير حالة الحساب؟")) return;
    }

    if (type === "commission") {
        const value = prompt("نسبة العمولة من 0 إلى 100");

        if (value === null || value.trim() === "") return;

        data.value = Number(value);
    }

    if (type === "password") {
        const value = prompt("كلمة المرور الجديدة");

        if (!value) return;

        data.value = value;
    }

    await action(async () => {
        await api(
            `/api/admin/users/${id}`,
            "PATCH",
            data
        );

        await showAdmin();
    });
}

// تحديث حالة الاتصال والإشعارات

setInterval(async () => {
    if (!cur) return;

    try {
        await api("/api/heartbeat", "POST");

        const data = await api("/api/notifications");

        const count = data.notifications.filter(
            n => !n.is_read
        ).length;

        const badge = document.getElementById(
            "notificationCount"
        );

        if (badge) {
            badge.textContent = count || "";
        }

    } catch (err) {
        console.error(err);
    }
}, 15000);

// تشغيل الموقع

async function start() {
    try {
        const data = await api("/api/me");
        cur = data.user;
    } catch {
        cur = null;
    }

    let page = sessionStorage.getItem(
        "kw_current_page"
    ) || "projects";

if (!cur && ![
    "projects",
    "services",
    "users",
    "login",
    "register"
].includes(page)) {
    page = "projects";
}

    if (cur && ["login", "register"].includes(page)) {
        page = "projects";
    }

    if (page === "admin" && !admin()) {
        page = "projects";
    }

    await navigate(page);
}






// ========================================
// KananWork - WALLET & ADVANCED FEATURES
// ========================================

const AK = {
    lang: localStorage.getItem("ak_lang") || "ar",
    theme: localStorage.getItem("ak_theme") || "light"
};

const AK_TEXT = {
    ar: [
        "المحفظة", "الرصيد المتاح", "الرصيد المعلق",
        "الأرباح", "إيداع", "سحب", "الإدارة المالية",
        "العمولة", "إرسال الطلب", "إغلاق", "المشاريع",
        "الخدمات", "المستخدمون", "المحادثات",
        "الإشعارات", "حسابي", "تسجيل الدخول",
        "إنشاء حساب", "تسجيل الخروج", "نظام مالي تجريبي"
    ],
    en: [
        "Wallet", "Available Balance", "Pending Balance",
        "Earnings", "Deposit", "Withdraw", "Finance",
        "Commission", "Submit Request", "Close", "Projects",
        "Services", "Users", "Messages",
        "Notifications", "My Profile", "Login",
        "Register", "Logout", "Demo financial system"
    ],
    fr: [
        "Portefeuille", "Solde disponible", "Solde en attente",
        "Revenus", "Dépôt", "Retrait", "Finances",
        "Commission", "Envoyer", "Fermer", "Projets",
        "Services", "Utilisateurs", "Messages",
        "Notifications", "Mon profil", "Connexion",
        "Inscription", "Déconnexion", "Système financier de démonstration"
    ],
    tr: [
        "Cüzdan", "Kullanılabilir bakiye", "Bekleyen bakiye",
        "Kazançlar", "Para yatır", "Para çek", "Finans",
        "Komisyon", "Gönder", "Kapat", "Projeler",
        "Hizmetler", "Kullanıcılar", "Mesajlar",
        "Bildirimler", "Profilim", "Giriş",
        "Kayıt ol", "Çıkış", "Demo finans sistemi"
    ],
    es: [
        "Cartera", "Saldo disponible", "Saldo pendiente",
        "Ganancias", "Depositar", "Retirar", "Finanzas",
        "Comisión", "Enviar", "Cerrar", "Proyectos",
        "Servicios", "Usuarios", "Mensajes",
        "Notificaciones", "Mi perfil", "Iniciar sesión",
        "Registrarse", "Cerrar sesión", "Sistema financiero de demostración"
    ]
};

function akT(index) {
    return (AK_TEXT[AK.lang] || AK_TEXT.ar)[index];
}

function akE(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[c]);
}

function akMoney(value) {
    return new Intl.NumberFormat(AK.lang, {
        style: "currency",
        currency: "USD"
    }).format(Number(value) || 0);
}

async function akApi(url, method = "GET", data = null) {
    const options = {
        method,
        credentials: "same-origin",
        headers: {
            "Content-Type": "application/json"
        }
    };

    if (data !== null) {
        options.body = JSON.stringify(data);
    }

    const response = await fetch(url, options);
    const result = await response.json();

    if (!response.ok || !result.success) {
        throw new Error(result.message || "حدث خطأ");
    }

    return result;
}

// ========================================
// NOTIFICATIONS
// ========================================

function akToast(message, error = false) {
    const toast = document.createElement("div");

    toast.className = "ak-toast";

    if (error) {
        toast.classList.add("ak-error");
    }

    toast.textContent = message;

    document.body.appendChild(toast);

    setTimeout(() => toast.remove(), 3500);
}

async function akAction(callback) {
    try {
        await callback();
    } catch (error) {
        akToast(error.message, true);
    }
}

// ========================================
// MODAL
// ========================================

function akClose() {
    document.getElementById("ak-modal")?.remove();
}

function akModal(title, content) {
    akClose();

    const modal = document.createElement("div");

    modal.id = "ak-modal";
    modal.className = "ak-overlay";

    modal.innerHTML = `
        <section class="ak-modal">
            <div class="ak-header">
                <h2>${akE(title)}</h2>
                <button onclick="akClose()">✕</button>
            </div>
            ${content}
        </section>
    `;

    modal.onclick = event => {
        if (event.target === modal) akClose();
    };

    document.body.appendChild(modal);
}

function akStat(title, value) {
    return `
        <div class="ak-stat">
            <span>${akE(title)}</span>
            <h2>${akE(value)}</h2>
        </div>
    `;
}

// ========================================
// LANGUAGES
// ========================================
function akTranslate() {

    const languages = ["ar", "en", "fr", "tr", "es"];

    if (!languages.includes(AK.lang)) {
        AK.lang = "ar";
    }

    document.documentElement.lang = AK.lang;

    document.documentElement.dir =
        AK.lang === "ar" ? "rtl" : "ltr";

    document.documentElement.setAttribute("translate", "no");

    document.body.setAttribute("translate", "no");

    const words = [
        ["المشاريع", "Projects", "Projets", "Projeler", "Proyectos"],
        ["الخدمات", "Services", "Services", "Hizmetler", "Servicios"],
        ["المستقلون", "Freelancers", "Freelances", "Freelancerlar", "Freelancers"],
        ["تسجيل الدخول", "Login", "Connexion", "Giriş yap", "Iniciar sesión"],
        ["حساب جديد", "Register", "Inscription", "Kayıt ol", "Registrarse"],
        ["حسابي", "My profile", "Mon profil", "Profilim", "Mi perfil"],
        ["تسجيل الخروج", "Logout", "Déconnexion", "Çıkış yap", "Cerrar sesión"],
        ["الإدارة", "Administration", "Administration", "Yönetim", "Administración"]
    ];

    const index = languages.indexOf(AK.lang);

    document.querySelectorAll(".topbar nav > button")
        .forEach(element => {

            const text = element.textContent.trim();

            const row = words.find(item =>
                item.includes(text)
            );

            if (row && text !== row[index]) {
                element.textContent = row[index];
            }

        });

    const brand = document.querySelector(".brand");

    if (brand && brand.textContent.trim() !== "KananWork") {
        brand.textContent = "KananWork";
    }
}

function akLanguage(language) {
    if (!AK_TEXT[language]) return;

    AK.lang = language;

    localStorage.setItem("ak_lang", language);

    akTranslate();
    akToolbar();
}

// ========================================
// DARK MODE
// ========================================

function akTheme() {
    AK.theme = AK.theme === "dark" ? "light" : "dark";

    localStorage.setItem("ak_theme", AK.theme);

    akApplyTheme();
}

function akApplyTheme() {
    document.documentElement.classList.toggle(
        "ak-dark",
        AK.theme === "dark"
    );
}

// ========================================
// WALLET
// ========================================

async function akWallet() {
    await akAction(async () => {
        const data = await akApi("/api/wallet");

        akModal(akT(0), `
            <div class="ak-demo">${akT(19)}</div>

            <div class="ak-wallet">
                <p>${akT(1)}</p>
                <h1>${akMoney(data.balance)}</h1>

                <div class="ak-grid">
                    <div>
                        <p>${akT(2)}</p>
                        <h3>${akMoney(data.pending)}</h3>
                    </div>

                    <div>
                        <p>${akT(3)}</p>
                        <h3>${akMoney(data.earnings)}</h3>
                    </div>
                </div>
            </div>

            <div class="ak-actions">
                <button onclick="akRequest('deposit')">
                    ＋ ${akT(4)}
                </button>

                <button onclick="akRequest('withdraw')">
                    ↑ ${akT(5)}
                </button>
            </div>

            <h3>سجل العمليات المالية</h3>

            ${akTransactions(data.transactions)}

            <h3>طلبات السحب والإيداع</h3>

            ${akRequests(data.requests)}
        `);
    });
}

// ========================================
// TRANSACTIONS
// ========================================

function akTransactions(rows = []) {
    if (!rows.length) {
        return "<p>لا توجد عمليات مالية</p>";
    }

    return `
        <div class="ak-table-wrap">
            <table class="ak-table">
                <thead>
                    <tr>
                        <th>العملية</th>
                        <th>المبلغ</th>
                        <th>التاريخ</th>
                    </tr>
                </thead>

                <tbody>
                    ${rows.map(row => `
                        <tr>
                            <td>${akE(row.description || row.type)}</td>
                            <td>${akMoney(row.amount)}</td>
                            <td>${akE(row.created_at)}</td>
                        </tr>
                    `).join("")}
                </tbody>
            </table>
        </div>
    `;
}

function akStatus(status) {
    return ({
        pending: "قيد المراجعة",
        approved: "مقبول",
        rejected: "مرفوض"
    })[status] || status;
}

function akRequests(rows = [], manager = false) {
    if (!rows.length) {
        return "<p>لا توجد طلبات</p>";
    }

    return `
        <div class="ak-table-wrap">
            <table class="ak-table">
                <thead>
                    <tr>
                        ${manager ? "<th>المستخدم</th>" : ""}
                        <th>النوع</th>
                        <th>المبلغ</th>
                        <th>الحالة</th>
                        ${manager ? "<th>التحكم</th>" : ""}
                    </tr>
                </thead>

                <tbody>
                    ${rows.map(row => `
                        <tr>
                            ${manager ? `
                                <td>${akE(row.name)}</td>
                            ` : ""}

                            <td>
                                ${row.type === "deposit" ? akT(4) : akT(5)}
                            </td>

                            <td>${akMoney(row.amount)}</td>

                            <td>${akE(akStatus(row.status))}</td>

                            ${manager ? `
                                <td>
                                    ${row.status === "pending" ? `
                                        <button onclick="akProcess(
                                            ${Number(row.id)}, 'approve'
                                        )">قبول</button>

                                        <button class="ak-danger"
                                            onclick="akProcess(
                                                ${Number(row.id)}, 'reject'
                                            )">رفض</button>
                                    ` : "—"}
                                </td>
                            ` : ""}
                        </tr>
                    `).join("")}
                </tbody>
            </table>
        </div>
    `;
}

// ========================================
// DEPOSIT & WITHDRAW
// ========================================

function akRequest(type) {
    if (!["deposit", "withdraw"].includes(type)) return;

    const minimum = type === "deposit" ? 5 : 10;

    akModal(type === "deposit" ? akT(4) : akT(5), `
        <div class="ak-demo">${akT(19)}</div>

        <form id="ak-request-form">
            <label>المبلغ بالدولار</label>

            <input
                type="number"
                name="amount"
                min="${minimum}"
                max="10000"
                step="0.01"
                required
            >

            <label>طريقة الدفع</label>

            <select name="method">
                <option value="demo">Demo Payment</option>
            </select>

            <label>ملاحظات</label>

            <textarea name="details" maxlength="500"></textarea>

            <button type="submit">${akT(8)}</button>
        </form>

        <button onclick="akWallet()">${akT(0)}</button>
    `);

    document.getElementById("ak-request-form").onsubmit =
        async event => {
            event.preventDefault();

            const form = event.currentTarget;
            const button = form.querySelector("button");

            button.disabled = true;

            await akAction(async () => {
                const data = Object.fromEntries(
                    new FormData(form)
                );

                const result = await akApi(
                    "/api/wallet/" + type,
                    "POST",
                    data
                );

                akToast(result.message);

                await akWallet();
            });

            button.disabled = false;
        };
}

// ========================================
// ADMIN FINANCIAL DASHBOARD
// ========================================

async function akFinance() {
    await akAction(async () => {
        const data = await akApi("/api/admin/finance");

        const stats = data.stats;

        akModal(akT(6), `
            <div class="ak-demo">${akT(19)}</div>

            <div class="ak-grid">

                ${akStat(
                    "أرباح المنصة",
                    akMoney(stats.platform_earnings)
                )}

                ${akStat(
                    "أرصدة المستخدمين",
                    akMoney(stats.total_balance)
                )}

                ${akStat(
                    "الأرصدة المحجوزة",
                    akMoney(stats.total_pending)
                )}

                ${akStat(
                    "إجمالي الإيداعات",
                    akMoney(stats.total_deposits)
                )}

                ${akStat(
                    "إجمالي السحوبات",
                    akMoney(stats.total_withdrawals)
                )}

                ${akStat(
                    "الطلبات المعلقة",
                    stats.pending_requests
                )}

            </div>

            <div class="ak-panel">
                <h3>عمولة المنصة %</h3>

                <input
                    id="ak-commission"
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value="${Number(data.commission)}"
                >

                <button onclick="akCommission()">
                    حفظ العمولة
                </button>
            </div>

            <h3>طلبات الإيداع والسحب</h3>

            ${akRequests(data.requests, true)}

            <h3>محافظ المستخدمين</h3>

            <div class="ak-table-wrap">
                <table class="ak-table">
                    <thead>
                        <tr>
                            <th>الاسم</th>
                            <th>الرصيد</th>
                            <th>المعلق</th>
                            <th>الأرباح</th>
                        </tr>
                    </thead>

                    <tbody>
                        ${data.wallets.map(user => `
                            <tr>
                                <td>${akE(user.name)}</td>
                                <td>${akMoney(user.balance)}</td>
                                <td>${akMoney(user.pending)}</td>
                                <td>${akMoney(user.earnings)}</td>
                            </tr>
                        `).join("")}
                    </tbody>
                </table>
            </div>

            <h3>سجل العمليات</h3>

            ${akTransactions(data.transactions)}
        `);
    });
}

async function akCommission() {
    const input = document.getElementById("ak-commission");

    const value = Number(input.value);

    if (
        input.value === "" ||
        !Number.isFinite(value) ||
        value < 0 ||
        value > 100
    ) {
        return akToast("النسبة غير صحيحة", true);
    }

    await akAction(async () => {
        await akApi(
            "/api/admin/commission",
            "PATCH",
            { commission: value }
        );

        akToast("تم حفظ العمولة");

        await akFinance();
    });
}

async function akProcess(id, action) {
    if (!confirm("هل أنت متأكد من العملية التجريبية؟")) {
        return;
    }

    await akAction(async () => {
        await akApi(
            `/api/admin/finance/${id}`,
            "PATCH",
            { action, note: "" }
        );

        akToast("تم تحديث الطلب");

        await akFinance();
    });
}

// ========================================
// ADMIN OVERVIEW
// ========================================

async function akOverview() {
    await akAction(async () => {
        const data = await akApi("/api/admin/overview");

        const stats = data.stats;

        akModal("لوحة الإدارة المتقدمة", `
            <div class="ak-grid">

                ${akStat("المستخدمون", stats.users)}
                ${akStat("الحسابات الحقيقية", stats.real_users)}
                ${akStat("الحسابات التجريبية", stats.demo_users)}
                ${akStat("المتصلون", stats.online)}
                ${akStat("المشاريع", stats.projects)}
                ${akStat("العروض", stats.offers)}
                ${akStat("الخدمات", stats.services)}
                ${akStat("الرسائل", stats.messages)}
                ${akStat("المستقلون", stats.freelancers)}
                ${akStat("العملاء", stats.clients)}
                ${akStat("المشاريع المكتملة", stats.completed_projects)}
                ${akStat("الحسابات الموقوفة", stats.suspended_users)}

            </div>

            <button onclick="akFinance()">
                الإدارة المالية
            </button>

            <h3>بيانات المستخدمين</h3>

            <div class="ak-table-wrap">
                <table class="ak-table">
                    <thead>
                        <tr>
                            <th>ID</th>
                            <th>الاسم</th>
                            <th>اسم المستخدم</th>
                            <th>البريد</th>
                            <th>الدولة</th>
                            <th>المدينة</th>
                            <th>الواتساب</th>
                            <th>آخر ظهور</th>
                            <th>الحالة</th>
                        </tr>
                    </thead>

                    <tbody>
                        ${data.users.map(user => `
                            <tr>
                                <td>${Number(user.id)}</td>
                                <td>${akE(user.name)}</td>
                                <td>${akE(user.username)}</td>
                                <td>${akE(user.email)}</td>
                                <td>${akE(user.country)}</td>
                                <td>${akE(user.city)}</td>
                                <td>${akE(user.whatsapp)}</td>
                                <td>${akE(user.last_seen)}</td>
                                <td>${user.active ? "نشط" : "موقوف"}</td>
                            </tr>
                        `).join("")}
                    </tbody>
                </table>
            </div>

            <h3>المشاريع</h3>

            ${data.projects.map(project => `
                <div class="ak-panel">
                    <h3>${akE(project.title)}</h3>

                    <p>${akE(project.owner_name)}</p>

                    <p>
                        ${akMoney(project.budget_min)}
                        -
                        ${akMoney(project.budget_max)}
                    </p>

                    ${project.status === "open" ? `
                        <button onclick="akAdminOffer(
                            ${Number(project.id)}
                        )">
                            تقديم عرض بحساب المدير
                        </button>
                    ` : ""}
                </div>
            `).join("")}
        `);
    });
}

// ========================================
// ADMIN OFFER
// ========================================

function akAdminOffer(projectId) {
    akModal("تقديم عرض", `
        <form id="ak-offer-form">
            <label>السعر بالدولار</label>

            <input
                type="number"
                name="price"
                min="0.01"
                step="0.01"
                required
            >

            <label>مدة التنفيذ بالأيام</label>

            <input
                type="number"
                name="duration"
                min="1"
                max="3650"
                required
            >

            <label>تفاصيل العرض</label>

            <textarea
                name="description"
                maxlength="10000"
                required
            ></textarea>

            <button type="submit">إرسال العرض</button>
        </form>
    `);

    document.getElementById("ak-offer-form").onsubmit =
        async event => {
            event.preventDefault();

            const form = event.currentTarget;
            const button = form.querySelector("button");

            button.disabled = true;

            await akAction(async () => {
                await akApi(
                    `/api/admin/projects/${projectId}/offer`,
                    "POST",
                    Object.fromEntries(new FormData(form))
                );

                akToast("تم تقديم العرض");

                await akOverview();
            });

            button.disabled = false;
        };
}

// ========================================
// EDIT & DELETE OFFERS
// ========================================

async function akEditOffer(id, price, duration, description) {
    const newPrice = prompt("السعر الجديد", price);

    if (newPrice === null) return;

    const newDuration = prompt("مدة التنفيذ", duration);

    if (newDuration === null) return;

    const newDescription = prompt("تفاصيل العرض", description);

    if (newDescription === null) return;

    await akAction(async () => {
        await akApi(`/api/offers/${id}`, "PUT", {
            price: newPrice,
            duration: newDuration,
            description: newDescription
        });

        akToast("تم تعديل العرض");

        setTimeout(() => location.reload(), 700);
    });
}

async function akDeleteOffer(id) {
    if (!confirm("هل تريد سحب العرض؟")) return;

    await akAction(async () => {
        await akApi(`/api/offers/${id}`, "DELETE");

        akToast("تم سحب العرض");

        setTimeout(() => location.reload(), 700);
    });
}

// ========================================
// IMAGE CROPPER - MAX 2 MB
// ========================================

function akCrop(field) {
    if (!["avatar", "cover"].includes(field)) return;

    akModal("تعديل الصورة", `
        <p>الحد الأقصى للصورة 2 MB</p>

        <input
            type="file"
            id="ak-file"
            accept="image/jpeg,image/png,image/webp"
        >

        <canvas
            id="ak-canvas"
            width="${field === "avatar" ? 400 : 1000}"
            height="${field === "avatar" ? 400 : 350}"
            style="width:100%;max-width:500px"
        ></canvas>

        <label>تكبير وتصغير</label>

        <input
            id="ak-zoom"
            type="range"
            min="1"
            max="3"
            step="0.05"
            value="1"
        >

        <label>تحريك أفقي</label>

        <input
            id="ak-x"
            type="range"
            min="-100"
            max="100"
            value="0"
        >

        <label>تحريك عمودي</label>

        <input
            id="ak-y"
            type="range"
            min="-100"
            max="100"
            value="0"
        >

        <button id="ak-save" disabled>
            حفظ الصورة
        </button>
    `);

    const fileInput = document.getElementById("ak-file");
    const canvas = document.getElementById("ak-canvas");
    const ctx = canvas.getContext("2d");
    const zoom = document.getElementById("ak-zoom");
    const xInput = document.getElementById("ak-x");
    const yInput = document.getElementById("ak-y");
    const save = document.getElementById("ak-save");

    let picture = null;
    let generation = 0;

    function draw() {
        if (!picture) return;

        const scale = Math.max(
            canvas.width / picture.width,
            canvas.height / picture.height
        ) * Number(zoom.value);

        const width = picture.width * scale;
        const height = picture.height * scale;

        const maxX = (width - canvas.width) / 2;
        const maxY = (height - canvas.height) / 2;

        const x = -maxX + maxX * Number(xInput.value) / 100;
        const y = -maxY + maxY * Number(yInput.value) / 100;

        ctx.fillStyle = "#ffffff";

        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.drawImage(picture, x, y, width, height);
    }

    fileInput.onchange = () => {
        const current = ++generation;

        const file = fileInput.files[0];

        picture = null;
        save.disabled = true;

        if (!file) return;

        if (file.size > 2 * 1024 * 1024) {
            fileInput.value = "";
            return akToast("الصورة أكبر من 2 MB", true);
        }

        if (![
            "image/jpeg",
            "image/png",
            "image/webp"
        ].includes(file.type)) {
            return akToast("نوع الصورة غير مدعوم", true);
        }

        const url = URL.createObjectURL(file);
        const image = new Image();

        image.onload = () => {
            URL.revokeObjectURL(url);

            if (current !== generation) return;

            picture = image;

            zoom.value = 1;
            xInput.value = 0;
            yInput.value = 0;

            draw();

            save.disabled = false;
        };

        image.onerror = () => {
            URL.revokeObjectURL(url);
            akToast("تعذر فتح الصورة", true);
        };

        image.src = url;
    };

    zoom.oninput = draw;
    xInput.oninput = draw;
    yInput.oninput = draw;

    save.onclick = async () => {
        if (!picture) return;

        save.disabled = true;

        await akAction(async () => {
            let image = canvas.toDataURL("image/jpeg", 0.9);

            if (image.length > 2000000) {
                image = canvas.toDataURL("image/jpeg", 0.65);
            }

            if (image.length > 2000000) {
                throw new Error("الصورة كبيرة جداً");
            }

            await akApi("/api/profile", "PATCH", {
                [field]: image
            });

            akToast("تم حفظ الصورة");

            akClose();

            setTimeout(() => location.reload(), 700);
        });

        save.disabled = false;
    };
}

// ========================================
// TOOLBAR
// ========================================

function akToolbar() {
    document.getElementById("ak-toolbar")?.remove();

    const user = typeof cur !== "undefined" ? cur : null;

    const manager = user &&
        ["admin", "super_admin"].includes(user.role);

    const bar = document.createElement("div");

    bar.id = "ak-toolbar";
    bar.className = "ak-toolbar";

    bar.innerHTML = `
        <select id="ak-language">
            <option value="ar">🇵🇸 العربية</option>
            <option value="en">🇬🇧 English</option>
            <option value="fr">🇫🇷 Français</option>
            <option value="tr">🇹🇷 Türkçe</option>
            <option value="es">🇪🇸 Español</option>
        </select>

        <button onclick="akTheme()">☀ / ☾</button>

        ${user ? `
            <button onclick="akWallet()">
                💳 ${akT(0)}
            </button>

            
        ` : ""}

        ${manager ? `
            <button onclick="akOverview()">
                لوحة الإدارة
            </button>

            <button onclick="akFinance()">
                ${akT(6)}
            </button>
        ` : ""}
    `;

    const header = document.querySelector(".topbar");

    if (header) {
        header.after(bar);
    } else {
        document.body.prepend(bar);
    }

    const select = document.getElementById("ak-language");

    select.value = AK.lang;

    select.onchange = event => {
        akLanguage(event.target.value);
    };
}

// ========================================
// ANIMATIONS
// ========================================

function akAnimate() {
    if (window.matchMedia(
        "(prefers-reduced-motion: reduce)"
    ).matches) return;

    document.querySelectorAll(
        ".card, .project, .ak-stat"
    ).forEach(element => {
        if (element.dataset.akAnimated) return;

        element.dataset.akAnimated = "true";

        if (typeof element.animate !== "function") return;

        element.animate([
            {
                opacity: 0,
                transform: "translateY(15px)"
            },
            {
                opacity: 1,
                transform: "translateY(0)"
            }
        ], {
            duration: 400,
            easing: "ease-out"
        });
    });
}

// ========================================
// ADVANCED CSS
// ========================================

function akStyles() {
    if (document.getElementById("ak-styles")) return;

    const style = document.createElement("style");

    style.id = "ak-styles";

    style.textContent = `
        .ak-toolbar {
            display: flex;
            flex-wrap: wrap;
            justify-content: center;
            align-items: center;
            gap: 8px;
            padding: 12px;
            background: #263343;
        }

        .ak-toolbar button,
        .ak-toolbar select {
            width: auto;
            margin: 0;
        }

        .ak-overlay {
            position: fixed;
            inset: 0;
            z-index: 99999;
            background: rgba(0,0,0,.65);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 15px;
        }

        .ak-modal {
            box-sizing: border-box;
            width: min(100%, 1050px);
            max-height: 90vh;
            overflow: auto;
            background: white;
            color: #243447;
            border-radius: 18px;
            padding: 24px;
            animation: akOpen .3s ease;
        }

        .ak-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 10px;
        }

        .ak-header button {
            width: auto;
        }

        .ak-wallet {
            padding: 25px;
            border-radius: 20px;
            background: linear-gradient(
                135deg, #142b46, #2386bd
            );
            color: white;
            margin: 15px 0;
        }

        .ak-wallet h1 {
            color: white;
            font-size: 38px;
        }

        .ak-grid {
            display: grid;
            grid-template-columns:
                repeat(auto-fit, minmax(145px, 1fr));
            gap: 12px;
        }

        .ak-stat, .ak-panel {
            padding: 16px;
            border: 1px solid #dce3ea;
            border-radius: 12px;
            margin: 8px 0;
        }

        .ak-stat h2 {
            color: #2386bd;
        }

        .ak-actions {
            display: flex;
            gap: 10px;
            margin: 15px 0;
        }

        .ak-table-wrap {
            overflow-x: auto;
        }

        .ak-table {
            width: 100%;
            border-collapse: collapse;
            margin: 15px 0;
        }

        .ak-table th,
        .ak-table td {
            padding: 12px;
            text-align: start;
            border-bottom: 1px solid #dce3ea;
        }

        .ak-demo {
            padding: 12px;
            background: #fff3cd;
            color: #795600;
            border-radius: 8px;
            margin: 10px 0;
        }

        .ak-toast {
            position: fixed;
            bottom: 25px;
            inset-inline-end: 20px;
            max-width: 85vw;
            z-index: 100000;
            padding: 15px 20px;
            background: #16845b;
            color: white;
            border-radius: 10px;
            animation: akOpen .3s ease;
        }

        .ak-error,
        .ak-danger {
            background: #c0392b !important;
            color: white !important;
        }

        .ak-dark body {
            background: #101722;
            color: #e2e8f0;
        }

        .ak-dark .card,
        .ak-dark .ak-modal,
        .ak-dark .ak-stat,
        .ak-dark .ak-panel {
            background: #1e293b;
            color: #e2e8f0;
            border-color: #334155;
        }

        .ak-dark input,
        .ak-dark select,
        .ak-dark textarea {
            background: #263548;
            color: white;
            border-color: #475569;
        }

        button {
            transition:
                transform .2s,
                background .2s,
                box-shadow .2s;
        }

        button:hover:not(:disabled) {
            transform: translateY(-2px);
        }

        button:active:not(:disabled) {
            transform: scale(.97);
        }

        @keyframes akOpen {
            from {
                opacity: 0;
                transform: translateY(15px);
            }
            to {
                opacity: 1;
                transform: translateY(0);
            }
        }

        @media (max-width: 600px) {
            .ak-modal {
                padding: 14px;
            }

            .ak-wallet h1 {
                font-size: 30px;
            }
        }

        @media (prefers-reduced-motion: reduce) {
            .ak-modal,
            .ak-toast,
            button {
                animation: none;
                transition: none;
            }

            button:hover,
            button:active {
                transform: none;
            }
        }
    `;

    document.head.appendChild(style);
}

// ========================================
// START SYSTEM
// ========================================

function akStart() {
    akStyles();
    akApplyTheme();
    akTranslate();
    akToolbar();
    akAnimate();

    let previousUser = "";

    setInterval(() => {
        const user = typeof cur !== "undefined" ? cur : null;

        const identity = user
            ? String(user.id) + user.role
            : "guest";

        if (
            !document.getElementById("ak-toolbar") ||
            identity !== previousUser
        ) {
            previousUser = identity;
            akToolbar();
        }

        akTranslate();
        akAnimate();
    }, 800);
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", akStart);
} else {
    akStart();
}

function requireAccount() {
    if (cur || sessionStorage.getItem("kw_guest") === "1") {
        return true;
    }

    akClose();
    kwWelcome();
    return false;
}

const originalOpenProject = openProject;

openProject = async function(id) {
    if (!requireAccount()) return;
    return originalOpenProject(id);
};

const originalOpenProfile = openProfile;

openProfile = async function(id) {
    if (!requireAccount()) return;
    return originalOpenProfile(id);
};

const originalOpenChat = openChat;

openChat = async function(id) {
    if (!requireAccount()) return;
    return originalOpenChat(id);
};

const originalNavigate = navigate;
navigate = async function(page) {

    if (page === "welcome") {
        return kwWelcome();
    }

    const publicPages = [
        "projects",
        "services",
        "users",
        "login",
        "register"
    ];

    if (!cur) {

        if (!publicPages.includes(page)) {
            return kwWelcome();
        }

        if (
            ["services", "users"].includes(page) &&
            !requireAccount()
        ) {
            return;
        }
    }

    return originalNavigate(page);
};


// ========================================
// KananWork - NEW REGISTRATION
// ========================================

showRegister = async function () {

    layout(`
        <div class="auth card new-register">

            <h1>إنشاء حساب جديد</h1>
            <p>انضم إلى مجتمع KananWork</p>

            <form id="registerForm"
                  onsubmit="register(event)">
                  <div class="register-cover"
     onclick="chooseRegisterImage('cover')">

    <img id="registerCoverPreview" hidden>

    <span>📷 إضافة صورة الغلاف</span>

</div>

<div class="register-avatar"
     onclick="chooseRegisterImage('avatar')">

    <img id="registerAvatarPreview" hidden>

    <span>📷</span>

</div>

<small style="text-align:center">
    الصور اختيارية - الحد الأقصى 2 MB
</small>

                <label>الاسم الكامل</label>
                <input name="name"
                       autocomplete="name" required>

                <label>اسم المستخدم</label>
                <input name="username"
                       autocomplete="username"
                       pattern="[A-Za-z0-9_.]{3,20}"
                       required>

                <label>البريد الإلكتروني</label>
                <input name="email"
                       type="email" required>

                <label>الدولة</label>
                <select id="registerCountry"
                        name="country"
                        onchange="updateCountryCode()"
                        required>
                    <option value="">اختر الدولة</option>
                </select>

                <label>المدينة</label>
                <input name="city"
                       placeholder="اكتب اسم مدينتك"
                       required>

                <label>رقم الهاتف / واتساب</label>

                <div class="phone-row">
                    <select id="phoneCode" required>
                        <option value="+970">🇵🇸 +970</option>
                    </select>

                    <input id="phoneNumber"
                           type="tel"
                           inputmode="tel"
                           placeholder="رقم الهاتف"
                           required>
                </div>

                <label>تاريخ الميلاد</label>
                <input name="dob" type="date"
                       max="${new Date().toISOString().slice(0,10)}"
                       required>

                <label>نوع الحساب</label>

                <div class="account-options">

                    <label class="account-option">
                        <input type="radio"
                               name="account_type"
                               value="freelancer"
                               checked>
                        <span>💻 مستقل</span>
                        <small>أريد العمل وتقديم العروض</small>
                    </label>

                    <label class="account-option">
                        <input type="radio"
                               name="account_type"
                               value="client">
                        <span>💼 صاحب مشاريع</span>
                        <small>أريد توظيف المستقلين</small>
                    </label>

                    <label class="account-option">
                        <input type="radio"
                               name="account_type"
                               value="both">
                        <span>🚀 كلاهما</span>
                        <small>العمل ونشر المشاريع</small>
                    </label>

                </div>

                <label>كلمة المرور</label>

                <div class="password-field">

                    <input id="registerPassword"
                           name="password"
                           type="password"
                           autocomplete="new-password"
                           oninput="checkRegisterPassword()"
                           required>

                    <button type="button"
                        onclick="toggleRegisterPassword(
                            'registerPassword', this
                        )">👁</button>

                </div>

                <div class="password-meter">
                    <div id="passwordBar"></div>
                </div>

                <p id="passwordStrength">
                    قوة كلمة المرور
                </p>

                <div class="password-rules">
                    <p id="ruleLength">○ 8 أحرف على الأقل</p>
                    <p id="ruleUpper">○ حرف إنجليزي كبير</p>
                    <p id="ruleLower">○ حرف إنجليزي صغير</p>
                    <p id="ruleNumber">○ رقم واحد على الأقل</p>
                    <p id="ruleSymbol">○ رمز خاص (اختياري)</p>
                </div>

                <label>تأكيد كلمة المرور</label>

                <div class="password-field">

                    <input id="confirmPassword"
                           type="password"
                           autocomplete="new-password"
                           oninput="checkRegisterPassword()"
                           required>

                    <button type="button"
                        onclick="toggleRegisterPassword(
                            'confirmPassword', this
                        )">👁</button>

                </div>

                <p id="passwordMatch"></p>

                <button class="primary"
                        id="registerSubmit"
                        type="submit">
                    إنشاء الحساب
                </button>

            </form>

            <button onclick="navigate('login')">
                لدي حساب بالفعل
            </button>

        </div>
    `);

    await loadRegisterCountries();
};


// ========================================
// COUNTRIES & PHONE CODES
// ========================================

async function loadRegisterCountries() {

    const country = document.getElementById("registerCountry");
    const phone = document.getElementById("phoneCode");

    if (!country || !phone) return;

    const codes = `
    PS:970 EG:20 JO:962 SA:966 AE:971 QA:974
    KW:965 BH:973 OM:968 YE:967 IQ:964 SY:963
    LB:961 MA:212 DZ:213 TN:216 LY:218 SD:249
    SS:211 SO:252 DJ:253 MR:222 KM:269
    TR:90 US:1 CA:1 GB:44 FR:33 DE:49
    ES:34 IT:39 PT:351 NL:31 BE:32 CH:41
    AT:43 SE:46 NO:47 DK:45 FI:358 IS:354
    IE:353 PL:48 CZ:420 SK:421 HU:36
    RO:40 BG:359 GR:30 CY:357 MT:356
    AL:355 RS:381 BA:387 HR:385 SI:386
    ME:382 MK:389 XK:383 UA:380 RU:7
    BY:375 MD:373 LT:370 LV:371 EE:372
    GE:995 AM:374 AZ:994 KZ:7 UZ:998
    KG:996 TJ:992 TM:993 AF:93 PK:92
    IN:91 BD:880 LK:94 NP:977 BT:975
    MV:960 IR:98 CN:86 JP:81 KR:82
    KP:850 TW:886 HK:852 MO:853 MN:976
    TH:66 VN:84 KH:855 LA:856 MM:95
    MY:60 SG:65 ID:62 PH:63 BN:673
    TL:670 AU:61 NZ:64 FJ:679 PG:675
    WS:685 TO:676 VU:678 SB:677
    KI:686 TV:688 NR:674 PW:680
    FM:691 MH:692 BR:55 AR:54 CL:56
    CO:57 PE:51 VE:58 EC:593 BO:591
    PY:595 UY:598 GY:592 SR:597
    MX:52 GT:502 HN:504 SV:503
    NI:505 CR:506 PA:507 BZ:501
    CU:53 DO:1 HT:509 JM:1
    TT:1 BS:1 BB:1 AG:1 DM:1
    GD:1 KN:1 LC:1 VC:1
    ZA:27 NG:234 GH:233 KE:254
    ET:251 TZ:255 UG:256 RW:250
    BI:257 CD:243 CG:242 CM:237
    GA:241 GQ:240 CF:236 TD:235
    NE:227 ML:223 BF:226 SN:221
    GM:220 GN:224 GW:245 SL:232
    LR:231 CI:225 TG:228 BJ:229
    CV:238 ST:239 AO:244 ZM:260
    ZW:263 MW:265 MZ:258 BW:267
    NA:264 LS:266 SZ:268 MG:261
    MU:230 SC:248 ER:291
    AD:376 MC:377 SM:378 VA:39
    LI:423 LU:352
    AX:358 FO:298 GL:299 GI:350
    GG:44 JE:44 IM:44
    PR:1 VI:1 VG:1 AI:1
    BM:1 KY:1 MS:1 TC:1
    AW:297 CW:599 SX:1 BQ:599
    GP:590 MQ:596 GF:594
    BL:590 MF:590 PM:508
    RE:262 YT:262 NC:687 PF:689
    WF:681 CK:682 NU:683 TK:690
    AS:1 GU:1 MP:1
    FK:500 SH:290 IO:246
    NF:672 CX:61 CC:61
    SJ:47
    `;

    const lang = localStorage.getItem("ak_lang") || "ar";

    const names = new Intl.DisplayNames(
        [lang],
        { type: "region" }
    );

    const countries = codes.trim()
        .split(/\s+/)
        .map(item => {

            const [iso, code] = item.split(":");

            const flag = [...iso].map(
                char => String.fromCodePoint(
                    127397 + char.charCodeAt(0)
                )
            ).join("");

            return {
                iso,
                code: "+" + code,
                name: names.of(iso),
                flag
            };
        })
        .sort((a, b) =>
            a.name.localeCompare(b.name, lang)
        );

    country.replaceChildren();
    phone.replaceChildren();

    countries.forEach(item => {

        const option = new Option(
            `${item.flag} ${item.name}`,
            item.name
        );

        option.dataset.iso = item.iso;
        option.dataset.code = item.code;

        country.add(option);

        const phoneOption = new Option(
            `${item.flag} ${item.code} — ${item.name}`,
            item.code
        );

        phoneOption.dataset.iso = item.iso;

        phone.add(phoneOption);

    });

    country.selectedIndex = countries.findIndex(
        item => item.iso === "PS"
    );

    updateCountryCode();
}


function updateCountryCode() {

    const country =
        document.getElementById("registerCountry");

    const phone =
        document.getElementById("phoneCode");

    const selected = country?.selectedOptions[0];

    if (!selected || !phone) return;

    const index = Array.from(phone.options)
        .findIndex(o =>
            o.dataset.iso === selected.dataset.iso
        );

    if (index !== -1) {
        phone.selectedIndex = index;
    }
}


// ========================================
// SHOW / HIDE PASSWORD
// ========================================

function toggleRegisterPassword(id, button) {

    const input = document.getElementById(id);

    const hidden = input.type === "password";

    input.type = hidden ? "text" : "password";

    button.textContent = hidden ? "🙈" : "👁";

    button.setAttribute(
        "aria-label",
        hidden ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"
    );
}


// ========================================
// PASSWORD STRENGTH
// ========================================

function checkRegisterPassword() {

    const password =
        document.getElementById("registerPassword").value;

    const confirmation =
        document.getElementById("confirmPassword").value;

    const rules = [
        ["ruleLength", password.length >= 8],
        ["ruleUpper", /[A-Z]/.test(password)],
        ["ruleLower", /[a-z]/.test(password)],
        ["ruleNumber", /[0-9]/.test(password)],
        ["ruleSymbol", /[^A-Za-z0-9]/.test(password)]
    ];

    let score = 0;

    rules.forEach(([id, valid]) => {

        const element = document.getElementById(id);

        element.classList.toggle("rule-valid", valid);

        element.textContent =
            element.textContent.replace(
                /^[○✓]\s*/, valid ? "✓ " : "○ "
            );

        if (valid) score++;
    });

    const bar = document.getElementById("passwordBar");

    const strength =
        document.getElementById("passwordStrength");

    const labels = [
        "قوة كلمة المرور",
        "ضعيفة جداً",
        "ضعيفة",
        "متوسطة",
        "قوية",
        "قوية جداً"
    ];

    const colors = [
        "#94a3b8",
        "#dc2626",
        "#ef4444",
        "#eab308",
        "#22c55e",
        "#059669"
    ];

    bar.style.width = (score * 20) + "%";

    bar.style.background = colors[score];

    strength.textContent = labels[score];

    strength.style.color = colors[score];

    const match =
        document.getElementById("passwordMatch");

    if (confirmation) {

        const same = password === confirmation;

        match.textContent = same
            ? "✓ كلمتا المرور متطابقتان"
            : "✕ كلمتا المرور غير متطابقتين";

        match.style.color =
            same ? "#22c55e" : "#ef4444";

    } else {

        match.textContent = "";
    }

    return rules.slice(0, 4).every(rule => rule[1])
        && password === confirmation;
}


// ========================================
// CREATE ACCOUNT
// ========================================

register = async function(event) {

    event.preventDefault();

    if (!checkRegisterPassword()) {

        akToast(
            "تأكد من قوة كلمة المرور وتطابقها",
            true
        );

        return;
    }

    const button =
        document.getElementById("registerSubmit");

    const data = formData("registerForm");
    data.avatar = registerImages.avatar;
    data.cover = registerImages.cover;

    data.confirm_password =
    document.getElementById("confirmPassword").value;

    const code =
        document.getElementById("phoneCode").value;

    const number =
        document.getElementById("phoneNumber")
            .value.trim().replace(/[\s()-]/g, "");

    if (!/^\d{4,14}$/.test(number)) {

        akToast("رقم الهاتف غير صحيح", true);
        return;
    }

    data.whatsapp = code + number;

    if (!/^\+[1-9]\d{6,14}$/.test(data.whatsapp)) {

        akToast("تحقق من رمز الدولة ورقم الهاتف", true);
        return;
    }

    button.disabled = true;

    button.textContent = "جاري إنشاء الحساب...";

    try {

        const result = await api(
            "/api/register",
            "POST",
            data
        );

        cur = result.user;

        akToast("تم إنشاء حسابك بنجاح 🎉");

        sessionStorage.removeItem("kw_guest");
        await navigate("register-success");

    } catch (error) {

        akToast(error.message, true);

        await kwLoadCaptcha("register");

    } finally {

        button.disabled = false;

        button.textContent = "إنشاء الحساب";
    }
};

const registerImages = {
    avatar: "",
    cover: ""
};

function chooseRegisterImage(type) {

    const input = document.createElement("input");

    input.type = "file";
    input.accept = "image/jpeg,image/png,image/webp";

    input.onchange = () => {

        const file = input.files[0];

        if (!file) return;

        if (file.size > 2 * 1024 * 1024) {
            akToast("حجم الصورة أكبر من 2 MB", true);
            return;
        }

        if (!["image/jpeg", "image/png", "image/webp"]
            .includes(file.type)) {
            akToast("نوع الصورة غير مدعوم", true);
            return;
        }

        const reader = new FileReader();

        reader.onload = () => {

            const image = new Image();

            image.onload = () => {

                const canvas = document.createElement("canvas");

                canvas.width = type === "avatar" ? 400 : 1000;
                canvas.height = type === "avatar" ? 400 : 350;

                const ctx = canvas.getContext("2d");

                const scale = Math.max(
                    canvas.width / image.width,
                    canvas.height / image.height
                );

                const w = image.width * scale;
                const h = image.height * scale;

                ctx.drawImage(
                    image,
                    (canvas.width - w) / 2,
                    (canvas.height - h) / 2,
                    w,
                    h
                );

                registerImages[type] =
                    canvas.toDataURL("image/jpeg", 0.85);

                const preview = document.getElementById(
                    type === "avatar"
                        ? "registerAvatarPreview"
                        : "registerCoverPreview"
                );

                if (preview) {
                    preview.src = registerImages[type];
                    preview.hidden = false;
                }

                akToast("تم اختيار الصورة بنجاح");
            };

            image.onerror = () =>
                akToast("تعذر فتح الصورة", true);

            image.src = reader.result;
        };

        reader.readAsDataURL(file);
    };

    input.click();
}


/* KananWork - UNIQUE PAGE ANIMATIONS */

(function () {

    if (window.akPageMotion) return;
    window.akPageMotion = true;

    const css = document.createElement("style");

    css.textContent = `

    .ak-motion-banner {
        position: relative;
        overflow: hidden;
        padding: 25px;
        margin: 15px 0 25px;
        border-radius: 18px;
        background: linear-gradient(
            120deg, #0f172a, #312e81, #0891b2
        );
        color: white;
        text-align: center;
        animation: akBannerIn .4s ease;
    }

    .ak-motion-banner h2 {
        color: white;
        margin: 10px 0;
    }

    .ak-motion-icon {
        display: inline-block;
        font-size: 42px;
    }

    .brand {
        animation: akBrandMove 3s ease-in-out infinite;
    }

    @keyframes akBrandMove {
        50% {
            filter: drop-shadow(0 0 9px #22d3ee);
            transform: translateY(-2px);
        }
    }

    @keyframes akBannerIn {
        from {
            opacity: 0;
            transform: translateY(12px);
        }
        to {
            opacity: 1;
            transform: translateY(0);
        }
    }

    .ak-motion-code {
        background: #020617;
        color: #86efac;
        padding: 18px;
        border-radius: 12px;
        direction: ltr;
        text-align: left;
        font-family: Consolas, monospace;
        min-height: 60px;
        overflow-wrap: anywhere;
    }

    .ak-motion-marquee {
        white-space: nowrap;
        width: max-content;
        animation: akMarquee 12s linear infinite;
    }

    @keyframes akMarquee {
        from { transform: translateX(-100%); }
        to { transform: translateX(100vw); }
    }

    .ak-motion-float {
        animation: akFloat 2.5s ease-in-out infinite;
    }

    @keyframes akFloat {
        50% {
            transform: translateY(-12px) rotate(6deg);
        }
    }

    .ak-motion-pulse {
        animation: akPulse 2s ease infinite;
    }

    @keyframes akPulse {
        50% {
            transform: scale(1.12);
            filter: drop-shadow(0 0 15px #67e8f9);
        }
    }

    .ak-motion-swing {
        animation: akSwing 2s ease-in-out infinite;
    }

    @keyframes akSwing {
        25% { transform: rotate(12deg); }
        75% { transform: rotate(-12deg); }
    }

    .ak-motion-wave {
        display: flex;
        justify-content: center;
        gap: 7px;
        padding: 12px;
    }

    .ak-motion-wave span {
        width: 9px;
        height: 9px;
        background: #67e8f9;
        border-radius: 50%;
        animation: akWave 1s infinite;
    }

    .ak-motion-wave span:nth-child(2) {
        animation-delay: .15s;
    }

    .ak-motion-wave span:nth-child(3) {
        animation-delay: .3s;
    }

    @keyframes akWave {
        50% { transform: translateY(-10px); }
    }

    .ak-motion-banner::before {
        content: "";
        position: absolute;
        width: 150px;
        height: 150px;
        border-radius: 50%;
        background: #ffffff12;
        top: -70px;
        right: -30px;
        pointer-events: none;
        animation: akFloat 5s infinite;
    }

    @media (prefers-reduced-motion: reduce) {
        .ak-motion-banner,
        .ak-motion-banner *,
        .ak-motion-banner::before,
        .brand {
            animation: none !important;
        }
    }
    `;

    document.head.appendChild(css);

    /* النصوص باللغات الخمس */

    const pages = {

        projects: {
            icon: "🚀",
            motion: "float",
            text: [
                "اكتشف فرصاً جديدة",
                "Discover new opportunities",
                "Découvrez de nouvelles opportunités",
                "Yeni fırsatları keşfet",
                "Descubre nuevas oportunidades"
            ]
        },

        services: {
            icon: "💻",
            motion: "float",
            text: [
                "حوّل مهاراتك إلى نجاح",
                "Turn your skills into success",
                "Transformez vos talents en succès",
                "Yeteneklerini başarıya dönüştür",
                "Convierte tus habilidades en éxito"
            ]
        },

        users: {
            icon: "🌍",
            motion: "pulse",
            text: [
                "مواهب من جميع أنحاء العالم",
                "Global talent without borders",
                "Des talents sans frontières",
                "Sınır tanımayan yetenekler",
                "Talento sin fronteras"
            ]
        },

        messages: {
            icon: "💬",
            motion: "float",
            text: [
                "تواصل وابدأ التعاون",
                "Connect and collaborate",
                "Communiquez et collaborez",
                "Bağlan ve iş birliği yap",
                "Conecta y colabora"
            ]
        },

        notifications: {
            icon: "🔔",
            motion: "swing",
            text: [
                "تابع آخر المستجدات",
                "Stay up to date",
                "Restez informé",
                "Güncel kal",
                "Mantente informado"
            ]
        },

        wallet: {
            icon: "💳",
            motion: "pulse",
            text: [
                "محفظتك الرقمية",
                "Your digital wallet",
                "Votre portefeuille numérique",
                "Dijital cüzdanın",
                "Tu cartera digital"
            ]
        },

        admin: {
            icon: "⚙️",
            motion: "swing",
            text: [
                "مركز التحكم والإدارة",
                "Administration center",
                "Centre d'administration",
                "Yönetim merkezi",
                "Centro de administración"
            ]
        },

        profile: {
            icon: "⭐",
            motion: "pulse",
            text: [
                "اصنع هويتك المهنية",
                "Build your professional identity",
                "Créez votre identité professionnelle",
                "Profesyonel kimliğini oluştur",
                "Crea tu identidad profesional"
            ]
        },

        offer: {
            icon: "📨",
            motion: "float",
            text: [
                "اجعل عرضك مميزاً",
                "Make your proposal stand out",
                "Démarquez votre proposition",
                "Teklifini öne çıkar",
                "Haz que tu propuesta destaque"
            ]
        },

        register: {
            icon: "✨",
            motion: "pulse",
            text: [
                "مستقبلك يبدأ هنا",
                "Your future starts here",
                "Votre avenir commence ici",
                "Geleceğin burada başlıyor",
                "Tu futuro empieza aquí"
            ]
        },

        login: {
            icon: "🔐",
            motion: "float",
            text: [
                "مرحباً بعودتك",
                "Welcome back",
                "Bon retour",
                "Tekrar hoş geldin",
                "Bienvenido de nuevo"
            ]
        }
    };

    const languages = ["ar", "en", "fr", "tr", "es"];

    let currentPage = "projects";

    const reduced = matchMedia(
        "(prefers-reduced-motion: reduce)"
    );

    /* كتابة الأكواد ومسحها */

    const codes = [
        'print("Hello, World!")',
        'print("Welcome to KananWork")',
        'console.log("Dream Big");',
        'print("Build Your Future")',
        'const future = "Success";'
    ];

    let word = 0;
    let letter = 0;
    let deleting = false;
    let pause = 0;

    setInterval(() => {

        const el = document.getElementById(
            "akDynamicCode"
        );

        if (!el || document.hidden) return;

        if (reduced.matches) {
            el.textContent = codes[0];
            return;
        }

        const code = codes[word];

        if (!deleting) {

            if (letter < code.length) {
                letter++;
            } else if (++pause > 20) {
                deleting = true;
                pause = 0;
            }

        } else {

            if (letter > 0) {
                letter--;
            } else {
                deleting = false;
                word = (word + 1) % codes.length;
            }
        }

        el.textContent = code.slice(0, letter) + " ▌";

    }, 65);

    /* إضافة حركة خاصة لكل صفحة */

    function renderMotion() {

        const container =
            document.querySelector(".container");

        if (!container) return;

        const lang =
            localStorage.getItem("ak_lang") || "ar";

        const index = Math.max(
            0, languages.indexOf(lang)
        );

        const page = currentPage;

        const data = pages[page];

        if (!data) return;

        const old = container.querySelector(
            ".ak-motion-banner"
        );

        const key = page + "-" + lang;

        if (old && old.dataset.key === key) return;

        if (old) old.remove();

        const banner = document.createElement("div");

        banner.className = "ak-motion-banner";
        banner.dataset.key = key;

        banner.innerHTML = `
            <div class="ak-motion-icon
                ak-motion-${data.motion}">
                ${data.icon}
            </div>

            <h2>${data.text[index]}</h2>
        `;

        if (page === "projects") {

            banner.innerHTML += `
                <div class="ak-motion-code"
                     id="akDynamicCode">
                    print("Hello, World!")
                </div>
            `;

        }

        if (page === "services") {

            banner.innerHTML += `
                <div class="ak-motion-marquee">
                    HTML • CSS • Python • JavaScript
                    • UI/UX • Marketing • Design
                </div>
            `;

        }

        if (page === "messages") {

            banner.innerHTML += `
                <div class="ak-motion-wave">
                    <span></span>
                    <span></span>
                    <span></span>
                </div>
            `;

        }

        container.prepend(banner);
    }

    /* ربط الأنيميشن بالتنقل */

    function wrap(name, page) {

        const original = window[name];

        if (typeof original !== "function") return;

        window[name] = function (...args) {

            currentPage = page;

            const result = original.apply(this, args);

            Promise.resolve(result).then(
                renderMotion,
                () => {}
            );

            return result;
        };
    }

    wrap("showProjects", "projects");
    wrap("showServices", "services");
    wrap("showUsers", "users");
    wrap("showLogin", "login");
    wrap("showRegister", "register");
    wrap("showConversations", "messages");
    wrap("openChat", "messages");
    wrap("showNotifications", "notifications");
    wrap("showAdmin", "admin");
    wrap("openProfile", "profile");
    wrap("openProject", "offer");
    wrap("akWallet", "wallet");

    /* اكتشاف الصفحات الجديدة */

    let scheduled = false;

    const observer = new MutationObserver(records => {

        const changed = records.some(record =>
            Array.from(record.addedNodes).some(node =>
                node.nodeType === 1 &&
                !node.closest(".ak-motion-banner")
            )
        );

        if (!changed || scheduled) return;

        scheduled = true;

        requestAnimationFrame(() => {

            scheduled = false;

            renderMotion();

        });

    });

    observer.observe(document.body, {
        childList: true,
        subtree: true
    });

    renderMotion();

})();


/* KananWork - MARKETPLACE V2 */

async function akAdvancedSearch() {

    akModal("البحث المتقدم", `
        <form id="akSearchForm"
              onsubmit="akExecuteSearch(event)">

            <label>البحث</label>
            <input name="q"
                   placeholder="اسم المشروع أو كلمة مفتاحية">

            <label>التخصص</label>
            <select name="category">
                <option value="">جميع التخصصات</option>
                <option>برمجة وتطوير</option>
                <option>تصميم</option>
                <option>تسويق</option>
                <option>كتابة وترجمة</option>
                <option>تحليل البيانات</option>
            </select>

            <label>المهارات</label>
            <input name="skills"
                   placeholder="Python, HTML, CSS">

            <label>أقل ميزانية ($)</label>
            <input name="min" type="number"
                   min="0" value="0">

            <label>أعلى ميزانية ($)</label>
            <input name="max" type="number"
                   min="0" value="10000">

            <label>أقصى مدة تنفيذ بالأيام</label>
            <input name="duration" type="number"
                   min="1" value="365">

            <button class="primary" type="submit">
                🔍 بحث
            </button>

        </form>
    `);
}


async function akExecuteSearch(event) {

    event.preventDefault();

    try {

        const data = formData("akSearchForm");

        const query = new URLSearchParams(data);

        const result = await api(
            "/api/search/advanced?" + query.toString()
        );

        akClose();

        layout(`
            <div class="sectionHeader">
                <h2>نتائج البحث (${result.total})</h2>

                <button onclick="akAdvancedSearch()">
                    تعديل البحث
                </button>
            </div>

            ${result.projects.length
                ? result.projects.map(p => `
                    <div class="ak-favorite-wrapper">

                        ${projectCard(p)}

                        <button class="ak-heart"
                            onclick="akToggleFavorite(
                                'project', ${p.id}, this
                            )">
                            ♡ حفظ
                        </button>

                    </div>
                `).join("")
                : "<div class='card'>لا توجد نتائج</div>"
            }
        `);

        akSyncFavorites();

    } catch (err) {
        akToast(err.message);
    }
}


/* ==========================================
   FAVORITES
========================================== */

async function akToggleFavorite(kind, id, button) {

    if (!cur) {
        navigate("login");
        return;
    }

    if (button.disabled) return;

    button.disabled = true;

    try {

        const saved = button.dataset.saved === "1";

        const result = await api(
            `/api/favorites/${kind}/${id}`,
            saved ? "DELETE" : "POST"
        );

        button.dataset.saved =
            result.favorite ? "1" : "0";

        button.textContent = result.favorite
            ? "♥ محفوظ"
            : "♡ حفظ";

        button.classList.toggle(
            "saved", result.favorite
        );

        akToast(
            result.favorite
                ? "تمت الإضافة للمفضلة"
                : "تم الحذف من المفضلة"
        );

    } catch (err) {

        akToast(err.message);

    } finally {

        button.disabled = false;

    }
}


async function akSyncFavorites() {

    if (!cur) return;

    try {

        const result = await api("/api/favorites");

        const saved = new Set([
            ...result.projects.map(
                p => "project-" + p.id
            ),
            ...result.services.map(
                s => "service-" + s.id
            )
        ]);

        document.querySelectorAll(
            ".ak-heart[data-kind][data-id]"
        ).forEach(button => {

            const key =
                button.dataset.kind + "-" +
                button.dataset.id;

            const active = saved.has(key);

            button.dataset.saved = active ? "1" : "0";

            button.textContent = active
                ? "♥ محفوظ"
                : "♡ حفظ";

            button.classList.toggle("saved", active);

        });

    } catch (err) {
        console.warn(err.message);
    }
}


async function akFavoritesPage() {

    if (!cur) {
        navigate("login");
        return;
    }

    try {

        const result = await api("/api/favorites");

        layout(`

            <div class="hero">
                <h1>♥ المفضلة</h1>
                <p>جميع المشاريع والخدمات التي حفظتها</p>
            </div>

            <h2>المشاريع (${result.projects.length})</h2>

            ${result.projects.map(p => `

                <div class="ak-favorite-wrapper">

                    ${projectCard(p)}

                    <button class="danger"
                        onclick="akRemoveFavorite(
                            'project', ${p.id}
                        )">
                        إزالة من المفضلة
                    </button>

                </div>

            `).join("") || "<p>لا توجد مشاريع محفوظة</p>"}

            <h2>الخدمات (${result.services.length})</h2>

            <div class="serviceGrid">

                ${result.services.map(s => `

                    <div class="ak-favorite-wrapper">

                        ${serviceCard(s)}

                        <button class="danger"
                            onclick="akRemoveFavorite(
                                'service', ${s.id}
                            )">
                            إزالة من المفضلة
                        </button>

                    </div>

                `).join("")}

            </div>

        `);

    } catch (err) {

        akToast(err.message);

    }
}


async function akRemoveFavorite(kind, id) {

    try {

        await api(
            `/api/favorites/${kind}/${id}`,
            "DELETE"
        );

        akFavoritesPage();

    } catch (err) {

        akToast(err.message);

    }
}


/* ==========================================
   ACCOUNT VERIFICATION
========================================== */

async function akVerificationPage() {

    if (!cur) {
        navigate("login");
        return;
    }

    try {

        const result = await api("/api/verification");

        if (result.verified) {

            akModal("توثيق الحساب", `
                <div class="ak-verified-box">
                    <h1>✓</h1>
                    <h2>حسابك موثق</h2>
                </div>
            `);

            return;
        }

        if (result.request?.status === "pending") {

            akModal("توثيق الحساب", `
                <h2>⏳ طلبك قيد المراجعة</h2>
                <p>انتظر قرار إدارة المنصة.</p>
            `);

            return;
        }

        akModal("طلب توثيق الحساب", `

            <form onsubmit="akSendVerification(event)">

                <h2>🔵 العلامة الزرقاء</h2>

                <p>أرسل طلباً إلى إدارة المنصة.</p>

                <textarea id="akVerificationReason"
                    minlength="10"
                    maxlength="2000"
                    placeholder="لماذا ترغب بتوثيق حسابك؟"
                    required></textarea>

                <button class="primary" type="submit">
                    إرسال الطلب
                </button>

            </form>

        `);

    } catch (err) {

        akToast(err.message);

    }
}


async function akSendVerification(event) {

    event.preventDefault();

    const reason = document.getElementById(
        "akVerificationReason"
    ).value.trim();

    try {

        await api("/api/verification", "POST", {
            reason: reason
        });

        akClose();

        akToast("تم إرسال طلب التوثيق");

    } catch (err) {

        akToast(err.message);

    }
}


/* ==========================================
   ADMIN VERIFICATION CENTER
========================================== */

async function akAdminVerification() {

    if (!admin()) return;

    try {

        const result = await api(
            "/api/admin/verification"
        );

        akModal("إدارة طلبات التوثيق", `

            ${result.requests.map(r => `

                <div class="card">

                    <h3>${e(r.name)}</h3>

                    <p>@${e(r.username)}</p>

                    <p>${e(r.reason)}</p>

                    <p>الحالة: ${e(r.status)}</p>

                    ${r.status === "pending" ? `

                        <button class="primary"
                            onclick="akVerifyDecision(
                                ${r.user_id}, 'approved'
                            )">
                            ✓ قبول
                        </button>

                        <button class="danger"
                            onclick="akVerifyDecision(
                                ${r.user_id}, 'rejected'
                            )">
                            رفض
                        </button>

                    ` : ""}

                </div>

            `).join("") || "<p>لا توجد طلبات توثيق</p>"}

        `);

    } catch (err) {

        akToast(err.message);

    }
}


async function akVerifyDecision(id, decision) {

    try {

        await api(
            `/api/admin/verification/${id}`,
            "PATCH",
            { decision: decision }
        );

        akClose();

        akToast("تم تحديث حالة التوثيق");

        akAdminVerification();

    } catch (err) {

        akToast(err.message);

    }
}


/* ==========================================
   ADD MARKETPLACE BUTTONS
========================================== */

(function () {

    if (window.akMarketplaceV2) return;

    window.akMarketplaceV2 = true;

    function addButtons() {

        const topbar = document.querySelector(".topbar");

        if (!topbar) return;

        const key = cur
            ? String(cur.id) + "-" + String(admin())
            : "guest";

        const existing = document.getElementById(
            "akMarketplaceTools"
        );

        if (existing?.dataset.key === key) return;

        if (existing) existing.remove();

        const tools = document.createElement("div");

        tools.id = "akMarketplaceTools";
        tools.dataset.key = key;

        tools.innerHTML = `

            <button onclick="akAdvancedSearch()">
                🔍 بحث متقدم
            </button>

            ${cur ? `

                <button onclick="akFavoritesPage()">
                    ♥ المفضلة
                </button>

                <button onclick="akVerificationPage()">
                    🔵 توثيق الحساب
                </button>

            ` : ""}

            ${admin() ? `

                <button onclick="akAdminVerification()">
                    ✓ طلبات التوثيق
                </button>

            ` : ""}

        `;

        topbar.after(tools);
    }

    const oldProjectCard = projectCard;

    projectCard = function (p) {

        return `
            <div class="ak-favorite-wrapper">

                ${oldProjectCard(p)}

                <button class="ak-heart"
                    data-kind="project"
                    data-id="${Number(p.id)}"
                    onclick="event.stopPropagation();
                        akToggleFavorite(
                            'project', ${Number(p.id)}, this
                        )">
                    ♡ حفظ
                </button>

            </div>
        `;
    };

    const oldServiceCard = serviceCard;

    serviceCard = function (s) {

        return `
            <div class="ak-favorite-wrapper">

                ${oldServiceCard(s)}

                <button class="ak-heart"
                    data-kind="service"
                    data-id="${Number(s.id)}"
                    onclick="event.stopPropagation();
                        akToggleFavorite(
                            'service', ${Number(s.id)}, this
                        )">
                    ♡ حفظ
                </button>

            </div>
        `;
    };

    let timer;

    const observer = new MutationObserver(records => {

        const changed = records.some(record =>
            Array.from(record.addedNodes).some(node =>
                node.nodeType === 1 &&
                !node.closest("#akMarketplaceTools")
            )
        );

        if (!changed) return;

        clearTimeout(timer);

        timer = setTimeout(() => {

            addButtons();
            akSyncFavorites();

        }, 200);

    });

    observer.observe(document.body, {
        childList: true,
        subtree: true
    });

    addButtons();
    akSyncFavorites();

})();

/* KananWork - PROFESSIONAL PROJECT CARDS */

(function () {

    if (window.akProfessionalCards) return;
    window.akProfessionalCards = true;

    const originalCard = projectCard;

    projectCard = function (p) {

        const skills = String(p.skills || "")
            .split(/[,،]/)
            .map(s => s.trim())
            .filter(Boolean)
            .slice(0, 8);

        return `
            <div class="ak-pro-project">

                <div class="ak-project-top">

                    <span class="ak-category">
                        ${e(p.category || "مشروع عام")}
                    </span>

                    <button type="button"
                        onclick="akShareProject(${Number(p.id)})">
                        ↗ مشاركة
                    </button>

                </div>

                ${originalCard(p)}

                <div class="ak-project-skills">

                    ${skills.map(skill => `
                        <span>${e(skill)}</span>
                    `).join("")}

                </div>

            </div>
        `;
    };

})();


async function akShareProject(id) {

    const url = location.origin + "/projects/" + id;

    try {

        await navigator.clipboard.writeText(url);

        akToast("تم نسخ رابط المشروع");

    } catch {

        prompt("انسخ رابط المشروع", url);

    }
}


function kwWelcome() {

    stopChat();

    layout(`
        <div class="auth card kw-welcome">

            <h1>KananWork</h1>

            <h2>مرحباً بك في منصتنا</h2>

            <p>
                اكتشف فرص العمل والمشاريع والخدمات
                وتواصل مع المستقلين حول العالم.
            </p>

            <button class="primary"
                onclick="navigate('register')">
                إنشاء حساب جديد
            </button>

            <button
                onclick="navigate('login')">
                تسجيل الدخول
            </button>

            <button onclick="kwContinueGuest()">
                المتابعة كزائر
            </button>

        </div>
    `);
}

function kwContinueGuest() {

    sessionStorage.setItem("kw_guest", "1");

    navigate("projects");
}


async function kwLoadCaptcha(purpose) {
    const box = document.getElementById("kwCaptcha");

    if (!box) return;

    box.innerHTML = "جاري تحميل سؤال التحقق...";

    try {
        const data = await api(
            "/api/captcha?purpose=" + purpose
        );

        box.innerHTML = `
            <label>التحقق الأمني</label>

            <div class="kw-captcha-question">
                ${e(data.question)}
            </div>

            <input type="hidden"
                   name="captcha_token"
                   value="${e(data.token)}">

            <input name="captcha_answer"
                   inputmode="numeric"
                   placeholder="اكتب الإجابة"
                   required>

            <button type="button"
                    class="kw-captcha-refresh"
                    onclick="kwLoadCaptcha('${purpose}')">
                ↻ سؤال جديد
            </button>
        `;

    } catch (error) {
        box.textContent = error.message;
    }
}

const kwOldLoginPage = showLogin;

showLogin = function () {

    kwOldLoginPage();

    const form = document.getElementById("loginForm");

    form.querySelector('button.primary')
        .insertAdjacentHTML("beforebegin", `
            <div id="kwCaptcha"
                 class="kw-captcha"></div>
        `);

    kwLoadCaptcha("login");
};

const kwOldRegisterPage = showRegister;

showRegister = async function () {

    registerImages.avatar = "";
    registerImages.cover = "";

    await kwOldRegisterPage();

    const button = document.getElementById(
        "registerSubmit"
    );

    if (!button) return;

    button.insertAdjacentHTML("beforebegin", `
        <label>المهارات والخبرات</label>

        <input name="skills"
               maxlength="1000"
               placeholder="Python, HTML, Design...">

        <label class="kw-terms">

            <input type="checkbox"
                   name="accept_terms"
                   required>

            <span>
                أوافق على
               <a href="/terms"
   onclick="kwRegisterLegal(event, 'terms')">
                    شروط الاستخدام
                </a>
                و
               <a href="/privacy"
   onclick="kwRegisterLegal(event, 'privacy')">
    <a href="/privacy" target="_blank">
                    سياسة الخصوصية
                </a>
            </span>

        </label>

        <div id="kwCaptcha"
             class="kw-captcha"></div>
    `);

    await kwLoadCaptcha("register");
};

login = async function(event) {

    event.preventDefault();

    const form = document.getElementById("loginForm");

    const button = form.querySelector("button.primary");

    if (button.disabled) return;

    button.disabled = true;

    try {

        const data = await api(
            "/api/login",
            "POST",
            formData("loginForm")
        );

        cur = data.user;

        sessionStorage.removeItem("kw_guest");

        const destination = kwPendingDestination;

        kwPendingDestination = null;

        if (destination) {

            await destination();

        } else {

            await navigate("projects");
        }

    } catch (error) {

        akToast(error.message, true);

        await kwLoadCaptcha("login");

    } finally {

        button.disabled = false;
    }
};

function kwRegisterSuccess() {

    layout(`
        <div class="auth card kw-success">

            <h1>🎉</h1>

            <h2>تم إنشاء حسابك بنجاح</h2>

            <p>أهلاً بك ${e(cur.name)} في KananWork</p>

            <button class="primary"
                    onclick="navigate('projects')">
                الانتقال إلى المنصة
            </button>

            <button onclick="navigate('editProfile')">
                إكمال الملف الشخصي
            </button>

            <button onclick="akVerificationPage()">
                طلب توثيق الحساب
            </button>

            <button onclick="navigate('instructions')">
                تعليمات استخدام المنصة
            </button>

        </div>
    `);
}

function kwLegalPage(page, fromRegister = false) {
    const pages = {

        terms: {
            title: "شروط الاستخدام",
            content: `
                <h3>الحسابات</h3>
                <p>يجب تقديم بيانات صحيحة وعدم انتحال الهوية.</p>

                <h3>العمولة</h3>
                <p>تبلغ عمولة المنصة 5% من قيمة المشاريع والخدمات.</p>

                <h3>حقوق المستخدمين</h3>
                <p>يجب احترام الاتفاقات وحقوق الملكية الفكرية.</p>

                <h3>الإلغاء والاسترداد</h3>
                <p>تتم مراجعة النزاعات وطلبات الاسترداد بواسطة الإدارة.</p>

                <h3>المعاملات المالية</h3>
                <p>النظام المالي حالياً تجريبي ولا يمثل خدمة دفع حقيقية.</p>
            `
        },

        privacy: {
            title: "سياسة الخصوصية",
            content: `
                <h3>البيانات الشخصية</h3>
                <p>تستخدم بيانات الحساب لتقديم خدمات المنصة وإدارتها.</p>

                <h3>كلمات المرور</h3>
                <p>تخزن كلمات المرور بصورة مجزأة للحفاظ على أمان الحسابات.</p>

                <h3>الخصوصية</h3>
                <p>يجب عدم مشاركة البيانات الشخصية للآخرين دون إذن.</p>
            `
        },

        instructions: {
            title: "تعليمات استخدام المنصة",
            content: `
                <h3>للمستقلين</h3>
                <p>أكمل ملفك الشخصي وأضف مهاراتك وأعمالك وقدم عروضك.</p>

                <h3>لأصحاب المشاريع</h3>
                <p>انشر مشروعك وحدد الميزانية والمدة المطلوبة.</p>

                <h3>التوثيق</h3>
                <p>يمكن تقديم طلب توثيق الحساب لمراجعته بواسطة الإدارة.</p>

                <h3>الأمان</h3>
                <p>لا تشارك كلمة المرور مع أي شخص.</p>
            `
        }
    };

    const item = pages[page];

    if (!item) return;
    if (fromRegister) {

        const backText = ({
            ar: "العودة إلى التسجيل →",
            en: "← Back to registration",
            fr: "← Retour à l'inscription",
            tr: "← Kayda dön",
            es: "← Volver al registro"
        })[AK.lang] || "العودة إلى التسجيل →";

        akModal(item.title, `

            <div class="kw-register-legal">

                <button type="button"
                        class="kw-clear-back"
                        onclick="akClose()">
                    ${e(backText)}
                </button>

                <div class="kw-legal-content">
                    ${item.content}
                </div>

                <button type="button"
                        class="kw-clear-back"
                        onclick="akClose()">
                    ${e(backText)}
                </button>

            </div>
        `);

        return;
    }
    stopChat();

    layout(`
        <div class="card kw-legal">

            <button onclick="navigate('projects')">
                العودة للرئيسية
            </button>

            <h1>${item.title}</h1>

            ${item.content}

        </div>
    `);
}

const kwPreviousNavigate = navigate;

navigate = async function(page) {

    if (["terms", "privacy", "instructions"].includes(page)) {
        return kwLegalPage(page);
    }

    if (page === "register-success") {

        if (!cur) return kwPreviousNavigate("login");

        return kwRegisterSuccess();
    }

    return kwPreviousNavigate(page);
};

const kwLegalPath = location.pathname.replace(/\/$/, "");
// ========================================
// KANANWORK - GUEST AND LOGIN SYSTEM
// ========================================

let kwPendingDestination = null;

const kwFinalNavigate = navigate;

navigate = async function(page) {

    if (cur) {
        return kwFinalNavigate(page);
    }

    const freePages = [
        "login",
        "register",
        "terms",
        "privacy",
        "instructions"
    ];

    if (freePages.includes(page)) {
        return kwFinalNavigate(page);
    }

    if (page === "welcome") {
        return kwWelcome();
    }

    const guestPages = [
        "projects",
        "services",
        "users"
    ];

    if (guestPages.includes(page)) {

        if (sessionStorage.getItem("kw_guest") === "1") {

            return kwFinalNavigate(page);
        }

        kwPendingDestination = () =>
            navigate(page);

        return kwWelcome();
    }

    kwPendingDestination = () =>
        navigate(page);

    return kwFinalNavigate("login");
};


kwWelcome = function() {

    stopChat();
    akClose();

    layout(`
        <div class="auth card kw-welcome">

          <button class="kw-welcome-back"
            onclick="kwContinueGuest()">
             ${({
               ar: "→ رجوع",
               en: "← Back",
               fr: "← Retour",
               tr: "← Geri",
               es: "← Volver"
              })[AK.lang] || "→ رجوع"}
           </button>

            <h1>KananWork</h1>

            <div class="kw-welcome-icons">
                <span>💻</span>
                <span>🚀</span>
                <span>💼</span>
                <span>🌍</span>
            </div>

            <h2>مرحباً بك في منصة العمل الحر</h2>

            <p class="kw-welcome-description">
                اعثر على فرص العمل والمشاريع،
                واعرض مهاراتك وتواصل مع المستقلين
                من جميع أنحاء العالم.
            </p>

            <div class="kw-welcome-features">
                <span>✓ فرص عمل</span>
                <span>✓ خدمات احترافية</span>
                <span>✓ تواصل مباشر</span>
            </div>

            <button class="primary"
                    onclick="navigate('login')">
                🔐 تسجيل الدخول
            </button>

            <button onclick="navigate('register')">
                👤 إنشاء حساب جديد
            </button>

            <button onclick="kwContinueGuest()">
                🌐 المتابعة كضيف
            </button>

        </div>
    `);
};


kwContinueGuest = async function() {

    sessionStorage.setItem("kw_guest", "1");

    const destination = kwPendingDestination;

    kwPendingDestination = null;

    if (destination) {
        return destination();
    }

    return navigate("projects");
};


const kwFinalOpenProject = openProject;

openProject = async function(id) {

    if (!cur &&
        sessionStorage.getItem("kw_guest") !== "1") {

        kwPendingDestination = () =>
            openProject(id);

        return kwWelcome();
    }

    return kwFinalOpenProject(id);
};


const kwFinalOpenProfile = openProfile;

openProfile = async function(id) {

    if (!cur &&
        sessionStorage.getItem("kw_guest") !== "1") {

        kwPendingDestination = () =>
            openProfile(id);

        return kwWelcome();
    }

    return kwFinalOpenProfile(id);
};


const kwFinalOpenChat = openChat;

openChat = async function(id) {

    if (!cur) {

        kwPendingDestination = () =>
            openChat(id);

        return navigate("login");
    }

    return kwFinalOpenChat(id);
};


const kwFinalFollow = followUser;

followUser = async function(id) {

    if (!cur) {

        kwPendingDestination = () =>
            openProfile(id);

        return navigate("login");
    }

    return kwFinalFollow(id);
};


const kwFinalLayout = layout;

layout = function(content) {

    kwFinalLayout(content);

    if (cur) return;

    const main = document.querySelector(
        "main.container"
    );

    if (!main) return;

    if (main.querySelector(
        ".kw-welcome, #loginForm, #registerForm, .kw-legal"
    )) return;

    main.insertAdjacentHTML("afterbegin", `
        <div class="card">

            <strong>أنت تتصفح كضيف</strong>

            <p>
                سجل الدخول للاستفادة من جميع
                خدمات KananWork.
            </p>

            <button class="primary"
                    onclick="navigate('login')">
                تسجيل الدخول
            </button>

            <button onclick="navigate('register')">
                إنشاء حساب
            </button>

        </div>
    `);
};

function kwRegisterLegal(event, page) {

    event.preventDefault();
    event.stopPropagation();

    kwLegalPage(page, true);
}


if (["/terms", "/privacy", "/instructions"].includes(kwLegalPath)) {

    window.addEventListener("load", () => {
        navigate(kwLegalPath.slice(1));
    });
}
// ========================================
// KANANWORK - SMART SKILLS & COUNTRY SEARCH
// ========================================

const KW_SKILLS = [
    "HTML", "CSS", "JavaScript", "TypeScript",
    "Python", "Java", "C", "C++", "C#",
    "PHP", "SQL", "React", "Angular", "Vue.js",
    "Node.js", "Flask", "Django", "Laravel",
    "WordPress", "Shopify", "Flutter",
    "Web Development", "Frontend Development",
    "Backend Development", "Full Stack Development",
    "UI/UX Design", "Graphic Design",
    "Photoshop", "Illustrator", "Figma",
    "AutoCAD", "Video Editing",
    "Microsoft Excel", "Power BI",
    "Data Entry", "Data Analysis",
    "Artificial Intelligence", "Machine Learning",
    "Digital Marketing", "SEO",
    "Content Writing", "Translation",
    "Customer Service", "Sales",
    "Project Management", "Accounting",
    "Arabic", "English", "French", "Turkish",
    "Spanish", "التصميم", "البرمجة",
    "الترجمة", "التسويق", "إدخال البيانات",
    "كتابة المحتوى", "خدمة العملاء"
];

function kwEnhanceSkills() {

    const field = document.querySelector(
        '#registerForm [name="skills"], ' +
        '#profileForm [name="skills"], ' +
        '#projectForm [name="skills"]'
    );

    if (!field || field.dataset.kwEnhanced) return;

    field.dataset.kwEnhanced = "1";

    let selected = field.value
        .split(",")
        .map(s => s.trim())
        .filter(Boolean);

    field.hidden = true;

    const wrapper = document.createElement("div");

    wrapper.innerHTML = `
        <div class="kw-skills"></div>

        <input class="kw-skill-search"
               placeholder="ابحث عن مهارة أو أضف مهارة جديدة"
               autocomplete="off">

        <div class="kw-skill-suggestions" hidden></div>

        <small>اضغط Enter لإضافة مهارة جديدة</small>
    `;

    field.after(wrapper);

    const chips = wrapper.querySelector(".kw-skills");
    const search = wrapper.querySelector("input");
    const suggestions = wrapper.querySelector(
        ".kw-skill-suggestions"
    );

    function render() {

        field.value = selected.join(", ");

        chips.replaceChildren();

        selected.forEach(skill => {

            const chip = document.createElement("span");
            chip.className = "kw-skill";

            chip.append(document.createTextNode(skill));

            const remove = document.createElement("button");

            remove.type = "button";
            remove.textContent = "×";

            remove.onclick = () => {
                selected = selected.filter(s => s !== skill);
                render();
            };

            chip.appendChild(remove);
            chips.appendChild(chip);
        });
    }

    function add(skill) {

        skill = skill.trim();

        if (!skill || skill.length > 60) return;

        if (selected.length >= 20) {
            return akToast("الحد الأقصى 20 مهارة", true);
        }

        if (!selected.some(
            s => s.toLowerCase() === skill.toLowerCase()
        )) {

            if ([...selected, skill].join(", ").length > 1000) {
                return akToast("قائمة المهارات طويلة جداً", true);
            }

            selected.push(skill);
        }

        search.value = "";
        suggestions.hidden = true;

        render();
    }

    function suggest() {

        const query = search.value.trim().toLowerCase();

        const matches = KW_SKILLS.filter(skill =>
            skill.toLowerCase().includes(query) &&
            !selected.some(
                s => s.toLowerCase() === skill.toLowerCase()
            )
        ).slice(0, 12);

        suggestions.replaceChildren();

        matches.forEach(skill => {

            const button = document.createElement("button");

            button.type = "button";
            button.textContent = skill;
            button.onclick = () => add(skill);

            suggestions.appendChild(button);
        });

        suggestions.hidden = !matches.length;
    }

    search.addEventListener("input", suggest);
    search.addEventListener("focus", suggest);

    search.addEventListener("keydown", event => {

        if (event.key === "Enter") {
            event.preventDefault();
            add(search.value);
        }

        if (event.key === "Escape") {
            suggestions.hidden = true;
        }
    });

    render();
}

// البحث داخل قوائم الدول ومفاتيح الاتصال

function kwSearchableSelect(id, placeholder) {

    const select = document.getElementById(id);

    if (!select || select.dataset.kwSearchable) return;

    if (select.options.length < 2) return;

    select.dataset.kwSearchable = "1";

    const input = document.createElement("input");

    input.type = "search";
    input.placeholder = placeholder;
    input.autocomplete = "off";
    input.style.width = "100%";

    select.before(input);

    input.addEventListener("input", () => {

        const query = input.value.trim().toLowerCase();

        Array.from(select.options).forEach(option => {

            const text = [
                option.textContent,
                option.value,
                option.dataset.iso,
                option.dataset.code
            ].join(" ").toLowerCase();

            option.hidden = !text.includes(query);
        });
    });

    select.addEventListener("change", () => {

        input.value = "";

        Array.from(select.options).forEach(option => {
            option.hidden = false;
        });
    });
}

function kwEnhanceFields() {

    kwEnhanceSkills();

    kwSearchableSelect(
        "registerCountry",
        "ابحث عن الدولة..."
    );

    kwSearchableSelect(
        "phoneCode",
        "ابحث عن الدولة أو مفتاح الاتصال..."
    );
}

let kwFieldsPending = false;

const kwFieldsObserver = new MutationObserver(() => {

    if (kwFieldsPending) return;

    kwFieldsPending = true;

    requestAnimationFrame(() => {
        kwFieldsPending = false;
        kwEnhanceFields();
    });
});

kwFieldsObserver.observe(root, {
    childList: true,
    subtree: true
});

kwEnhanceFields();


// ========================================
// KANANWORK - SERVICE ORDERS
// ========================================

const kwOldServiceCard = serviceCard;

serviceCard = function(s) {

    const html = kwOldServiceCard(s);

    if (!client() || Number(cur.id) === Number(s.owner_id)) {
        return html;
    }

    const button = `
        <button class="primary"
                onclick="kwPurchaseService(
                    ${Number(s.id)},
                    ${Number(s.price)},
                    this
                )">
            شراء الخدمة
        </button>
    `;

    return html.replace(
        /<\/div>\s*$/,
        button + "</div>"
    );
};

const kwPurchaseKeys = new Map();

async function kwPurchaseService(id, price, button) {

    if (!cur) return navigate("login");

    if (!client()) {
        return akToast("حسابك لا يسمح بالشراء", true);
    }

    if (button.disabled) return;

    if (!confirm(
        "هل تريد شراء الخدمة بقيمة $" + price +
        " من رصيد محفظتك؟"
    )) return;

    button.disabled = true;

    if (!kwPurchaseKeys.has(id)) {

        kwPurchaseKeys.set(
            id,
            crypto.randomUUID()
        );
    }

    try {

        await api(
            `/api/services/${id}/purchase`,
            "POST",
            {
                request_key: kwPurchaseKeys.get(id)
            }
        );

        kwPurchaseKeys.delete(id);

        akToast("تم شراء الخدمة بنجاح");

        await navigate("service-orders");

    } catch (error) {

        akToast(error.message, true);

    } finally {

        button.disabled = false;
    }
}

async function kwServiceOrders() {

    if (!cur) return navigate("login");

    stopChat();

    await akAction(async () => {

        const data = await api("/api/service-orders");

        layout(`
            <div class="sectionHeader">

                <h2>
                    ${admin() ? "إدارة جميع الطلبات" : "طلبات الخدمات"}
                </h2>

                <button onclick="navigate('services')">
                    العودة للخدمات
                </button>

            </div>

            ${data.orders.map(o => `

                <div class="card">

                    <h3>${e(o.title)}</h3>

                    <p>رقم الطلب: #${Number(o.id)}</p>

                    <p>المشتري: ${e(o.buyer_name)}</p>

                    <p>البائع: ${e(o.seller_name)}</p>

                    <div class="meta">

                        <span>
                            القيمة:
                            ${akMoney(o.amount / 100)}
                        </span>

                        <span>
                            العمولة:
                            ${akMoney(o.commission / 100)}
                        </span>

                        <span>
                            صافي المستقل:
                            ${akMoney(o.seller_amount / 100)}
                        </span>

                    </div>

                    <p>
                        الحالة:
                        ${e(
                            o.status === "cancelled"
                            ? "ملغى"
                            : statusLabel(o.status)
                        )}
                    </p>

                    <small>${e(o.created_at)}</small>

                    ${Number(cur.id) === Number(o.seller_id)
                      && o.status === "in_progress" ? `

                        <button class="primary"
                                onclick="kwOrderAction(
                                    ${Number(o.id)},
                                    'deliver',
                                    this
                                )">
                            تسليم الخدمة
                        </button>

                    ` : ""}

                    ${Number(cur.id) === Number(o.buyer_id)
                      && o.status === "delivered" ? `

                        <button class="primary"
                                onclick="kwOrderAction(
                                    ${Number(o.id)},
                                    'complete',
                                    this
                                )">
                            استلام الخدمة
                        </button>

                    ` : ""}

                    ${admin() &&
                      !["completed", "cancelled"].includes(o.status)
                      ? `

                        <button class="danger"
                                onclick="kwOrderAction(
                                    ${Number(o.id)},
                                    'cancel',
                                    this
                                )">
                            إلغاء واسترداد المبلغ
                        </button>

                    ` : ""}

                </div>

            `).join("") || `
                <div class="card">
                    لا توجد طلبات خدمات حالياً.
                </div>
            `}
        `);
    });
}

async function kwOrderAction(id, type, button) {

    if (button.disabled) return;

    if (!confirm("هل أنت متأكد من تنفيذ العملية؟")) {
        return;
    }

    button.disabled = true;

    try {

        await api(
            `/api/service-orders/${id}/status`,
            "POST",
            {action: type}
        );

        akToast("تم تحديث الطلب بنجاح");

        await kwServiceOrders();

    } catch (error) {

        akToast(error.message, true);

    } finally {

        button.disabled = false;
    }
}

// ========================================
// KANANWORK - ACCOUNT SETTINGS
// ========================================

function kwSettings() {

    if (!cur) return navigate("login");

    stopChat();

    layout(`
        <div class="card">

            <h1>⚙ الإعدادات</h1>

            <button onclick="navigate('editProfile')">
                تعديل الملف الشخصي
            </button>

            <button onclick="navigate('change-password')">
                تغيير كلمة المرور
            </button>

            <button onclick="navigate('service-orders')">
                طلبات الخدمات
            </button>

            <button onclick="akWallet()">
                المحفظة
            </button>

            <button onclick="akVerificationPage()">
                توثيق الحساب
            </button>

            <button onclick="akTheme()">
                تغيير المظهر
            </button>

            <h3>لغة المنصة</h3>

            <select onchange="akLanguage(this.value)">

                ${[
                    ["ar", "العربية"],
                    ["en", "English"],
                    ["fr", "Français"],
                    ["tr", "Türkçe"],
                    ["es", "Español"]
                ].map(([code, name]) => `

                    <option value="${code}"
                        ${AK.lang === code ? "selected" : ""}>
                        ${name}
                    </option>

                `).join("")}

            </select>

            <button onclick="navigate('terms')">
                شروط الاستخدام
            </button>

            <button onclick="navigate('privacy')">
                سياسة الخصوصية
            </button>

            <button onclick="navigate('instructions')">
                تعليمات المنصة
            </button>

            <button class="danger" onclick="logout()">
                تسجيل الخروج
            </button>

        </div>
    `);
}

function kwChangePasswordPage() {

    if (!cur) return navigate("login");

    layout(`
        <div class="auth card">

            <button class="kw-back"
                    onclick="navigate('settings')">
                ← الرجوع
            </button>

            <h2>تغيير كلمة المرور</h2>

            <form id="kwPasswordForm"
                  onsubmit="kwChangePassword(event)">

                <label>كلمة المرور الحالية</label>

                <input name="old_password"
                       type="password"
                       autocomplete="current-password"
                       required>

                <label>كلمة المرور الجديدة</label>

                <input name="new_password"
                       type="password"
                       minlength="8"
                       maxlength="128"
                       autocomplete="new-password"
                       required>

                <label>تأكيد كلمة المرور الجديدة</label>

                <input name="confirm_password"
                       type="password"
                       minlength="8"
                       maxlength="128"
                       autocomplete="new-password"
                       required>

                <small>
                    8 أحرف على الأقل، حرف كبير
                    وحرف صغير ورقم.
                </small>

                <button class="primary">
                    حفظ كلمة المرور
                </button>

            </form>
        </div>
    `);
}

async function kwChangePassword(event) {

    event.preventDefault();

    const data = formData("kwPasswordForm");

    const button = event.currentTarget.querySelector(
        "button.primary"
    );

    if (button.disabled) return;

    if (data.new_password !== data.confirm_password) {

        return akToast(
            "كلمتا المرور غير متطابقتين",
            true
        );
    }

    if (
        !/[A-Z]/.test(data.new_password) ||
        !/[a-z]/.test(data.new_password) ||
        !/\d/.test(data.new_password)
    ) {

        return akToast(
            "كلمة المرور لا تحقق شروط الأمان",
            true
        );
    }

    button.disabled = true;

    try {

        await api(
            "/api/account/change-password",
            "POST",
            data
        );

        cur = null;

        sessionStorage.removeItem("kw_guest");

        akToast("تم تغيير كلمة المرور. سجل الدخول مجدداً.");

        await navigate("login");

    } catch (error) {

        akToast(error.message, true);

    } finally {

        button.disabled = false;
    }
}


// ========================================
// KANANWORK - SETTINGS & ORDERS NAVIGATION
// ========================================

const kwOrdersNavigate = navigate;

navigate = async function(page) {

    if ([
        "settings",
        "service-orders",
        "change-password"
    ].includes(page)) {

        if (!cur) return kwOrdersNavigate("login");

        sessionStorage.setItem("kw_current_page", page);

        stopChat();

        if (page === "settings") {
            return kwSettings();
        }

        if (page === "service-orders") {
            return kwServiceOrders();
        }

        if (page === "change-password") {
            return kwChangePasswordPage();
        }
    }

    return kwOrdersNavigate(page);
};

const kwOrdersLayout = layout;

layout = function(content) {

    kwOrdersLayout(content);

    if (!cur) return;

    const nav = document.querySelector(".topbar nav");

    if (!nav) return;

    nav.insertAdjacentHTML("beforeend", `

        <button class="icon-button"
                title="طلبات الخدمات"
                onclick="navigate('service-orders')">
            📦
        </button>

        <button class="icon-button"
                title="الإعدادات"
                onclick="navigate('settings')">
            ⚙
        </button>

    `);
};

// ========================================
// KANANWORK - BACK NAVIGATION
// ========================================

const kwHistory = [];

let kwActivePage = "projects";
let kwGoingBack = false;

const kwNavigationBefore = navigate;

navigate = async function(page) {

    if (!kwGoingBack && page !== kwActivePage) {

        kwHistory.push(kwActivePage);

        if (kwHistory.length > 50) {
            kwHistory.shift();
        }
    }

    kwActivePage = page;

    return kwNavigationBefore(page);
};

async function kwGoBack() {

    const previous = kwHistory.pop() || "projects";

    kwGoingBack = true;

    try {

        await navigate(previous);

    } finally {

        kwGoingBack = false;
    }
}

const kwBackLayout = layout;

layout = function(content) {

    kwBackLayout(content);

    const main = document.querySelector("main.container");

    if (!main) return;

    if (
        kwActivePage === "projects" &&
        !kwHistory.length
    ) return;

    if (main.querySelector(".kw-back")) return;

    main.insertAdjacentHTML("afterbegin", `

        <button class="kw-back"
                onclick="kwGoBack()">

            ${AK.lang === "ar" ? "→" : "←"}

            ${({
                ar: "رجوع",
                en: "Back",
                fr: "Retour",
                tr: "Geri",
                es: "Volver"
            })[AK.lang] || "رجوع"}

        </button>

    `);
};

// ========================================
// KANANWORK - VERIFIED ACCOUNTS
// ========================================

function kwVerifiedBadge(user) {

    if (!user) return "";

    const verified =
        user.verified === true ||
        user.verified === 1 ||
        user.role === "super_admin";

    if (!verified) return "";

    return `
        <span class="kw-verified"
              title="حساب موثق"
              aria-label="Verified account">

            ✓

        </span>
    `;
}

const kwVerifiedOwnerCard = ownerCard;

ownerCard = function(item) {

    const html = kwVerifiedOwnerCard(item);

    const badge = kwVerifiedBadge({

        verified: item.owner_verified,

        role: item.owner_role

    });

    if (!badge) return html;

    return html.replace(
        "</strong>",
        "</strong>" + badge
    );
};

const kwVerifiedProfile = openProfile;

openProfile = async function(id) {

    if (!requireAccount()) return;

    await kwVerifiedProfile(id);

    const heading = document.querySelector(
        ".profileInfo h1"
    );

    if (!heading) return;

    try {

        const data = await api(
            `/api/users/${Number(id)}`
        );

        if (!heading.isConnected) return;

        if (heading.querySelector(".kw-verified")) {
            return;
        }

        heading.insertAdjacentHTML(
            "beforeend",
            kwVerifiedBadge(data.user)
        );

    } catch (error) {

        console.error(error);
    }
};





// ========================================
// KANANWORK - IDENTITY VERIFICATION
// ========================================

akVerificationPage = async function() {

    if (!cur) return navigate("login");

    if (admin()) return akAdminVerification();

    stopChat();
    akClose();

    await akAction(async () => {

        const data = await api("/api/verification");

        cur.verified = data.verified;

        if (data.verified) {

            layout(`
                <div class="card kw-success">
                    <div class="kw-success-icon">✓</div>
                    <h2>حسابك موثق</h2>
                    <p>تمت الموافقة على توثيق هويتك.</p>
                    <button onclick="navigate('projects')">
                        متابعة إلى الموقع
                    </button>
                </div>
            `);

            return;
        }

        if (data.request?.status === "pending") {

            layout(`
                <div class="card kw-success">
                    <h1>⏳</h1>
                    <h2>طلبك قيد المراجعة</h2>
                    <p>سيصلك إشعار عند مراجعة الوثائق.</p>
                    <button onclick="akVerificationPage()">
                        تحديث الحالة
                    </button>
                </div>
            `);

            return;
        }

        layout(`
            <div class="card kw-identity">

                <h1>🛡 توثيق الهوية</h1>

                <p>
                    وثّق حسابك لتتمكن من نشر المشاريع
                    والخدمات وتقديم العروض.
                </p>

                ${["rejected", "revoked"].includes(
                    data.request?.status
                ) ? `
                    <div class="kw-identity-warning">
                        ${e(data.request.reason)}
                    </div>
                ` : ""}

                <form id="kwIdentityForm"
                      onsubmit="kwSubmitIdentity(event)">

                    <label>الاسم الكامل كما في الوثيقة</label>

                    <input name="full_name"
                           value="${e(cur.name)}"
                           minlength="3"
                           maxlength="150"
                           required>

                    <label>نوع الوثيقة</label>

                    <select name="document_type"
                            onchange="kwIdentityType(this.value)">

                        <option value="id">
                            الهوية الشخصية
                        </option>

                        <option value="passport">
                            جواز السفر
                        </option>

                    </select>

                    ${kwIdentityField(
                        "selfie",
                        "صورة شخصية واضحة (سيلفي)"
                    )}

                    ${kwIdentityField(
                        "front_image",
                        "الوجه الأمامي للهوية أو صفحة بيانات الجواز"
                    )}

                    <div id="kwIdentityBack">

                        ${kwIdentityField(
                            "back_image",
                            "الوجه الخلفي للهوية"
                        )}

                    </div>

                    <label class="kw-terms">

                        <input type="checkbox"
                               name="consent"
                               value="true"
                               required>

                        <span>
                            أوافق على معالجة وثائقي
                            لغرض مراجعة الهوية وفق
                            <a href="/privacy"
                               target="_blank"
                               rel="noopener noreferrer">
                                سياسة الخصوصية
                            </a>.
                        </span>

                    </label>

                    <button class="primary" type="submit">
                        إرسال طلب التوثيق
                    </button>

                </form>

            </div>
        `);
    });
};

function kwIdentityField(name, label) {

    return `
        <div class="kw-identity-upload">

            <label>${e(label)}</label>

            <input type="file"
                   name="${name}"
                   accept="image/jpeg,image/png,image/webp"
                   onchange="kwIdentityPreview(this)"
                   required>

            <img hidden alt="معاينة الصورة">

            <small>JPG / PNG / WEBP — Max 2 MB</small>

        </div>
    `;
}

function kwIdentityType(type) {

    const box = document.getElementById("kwIdentityBack");

    const input = box.querySelector("input");

    box.hidden = type === "passport";

    input.required = type === "id";

    input.disabled = type === "passport";

    if (type === "passport") {

        input.value = "";

        const img = box.querySelector("img");

        img.removeAttribute("src");

        img.hidden = true;
    }
}

function kwIdentityPreview(input) {

    const file = input.files[0];

    const preview = input.parentElement.querySelector("img");

    preview.hidden = true;

    preview.removeAttribute("src");

    if (!file) return;

    if (
        file.size > 2 * 1024 * 1024 ||
        !["image/jpeg", "image/png", "image/webp"]
            .includes(file.type)
    ) {

        input.value = "";

        return akToast(
            "اختر صورة صالحة لا تتجاوز 2 MB",
            true
        );
    }

    const reader = new FileReader();

    reader.onload = () => {

        if (input.files[0] !== file) return;

        preview.src = reader.result;

        preview.hidden = false;
    };

    reader.readAsDataURL(file);
}

async function kwSubmitIdentity(event) {

    event.preventDefault();

    const form = event.target;

    const button = form.querySelector(
        'button[type="submit"]'
    );

    if (button.disabled) return;

    button.disabled = true;

    button.textContent = "جاري إرسال الوثائق...";

    try {

        const response = await fetch(
            "/api/identity/submit",
            {
                method: "POST",
                credentials: "same-origin",
                body: new FormData(form)
            }
        );

        const result = await response.json();

        if (!response.ok || !result.success) {

            throw new Error(
                result.message || "تعذر إرسال الطلب"
            );
        }

        form.reset();

        form.querySelectorAll("img").forEach(img => {

            img.removeAttribute("src");

            img.hidden = true;
        });

        akToast("تم إرسال طلب التوثيق");

        await akVerificationPage();

    } catch (error) {

        akToast(error.message, true);

    } finally {

        button.disabled = false;

        button.textContent = "إرسال طلب التوثيق";
    }
}

// ========================================
// KANANWORK - ADMIN IDENTITY REVIEW
// ========================================

akAdminVerification = async function() {

    if (!admin()) return;

    akClose();

    await akAction(async () => {

        const data = await api(
            "/api/admin/verification"
        );

        layout(`

            <h1>🛡 إدارة توثيق الهوية</h1>

            <button onclick="akAdminVerification()">
                تحديث الطلبات
            </button>

            ${data.requests.map(r => `

                <div class="card kw-identity">

                    <h2>${e(r.name)}</h2>

                    <p>@${e(r.username)}</p>

                    <p>الاسم في الوثيقة: ${e(r.full_name)}</p>

                    <p>
                        الحالة:
                        ${e(({
                            pending: "قيد المراجعة",
                            approved: "موثق",
                            rejected: "مرفوض",
                            revoked: "ملغي"
                        })[r.status] || r.status)}
                    </p>

                    <p>${e(r.created_at)}</p>

                    ${r.has_documents ? `

                        <p>
                            نوع الوثيقة:
                            ${r.document_type === "id"
                                ? "هوية شخصية"
                                : "جواز سفر"}
                        </p>

                        <div class="kw-identity-grid">

                            ${kwAdminDocument(
                                r.user_id,
                                "selfie",
                                "الصورة الشخصية"
                            )}

                            ${kwAdminDocument(
                                r.user_id,
                                "front",
                                "صورة الوثيقة"
                            )}

                            ${r.document_type === "id"
                                ? kwAdminDocument(
                                    r.user_id,
                                    "back",
                                    "الوجه الخلفي"
                                ) : ""}

                        </div>

                    ` : ""}

                    ${r.status === "pending" ? `

                        ${r.has_documents ? `
                            <button class="primary"
                                onclick="akVerifyDecision(
                                    ${Number(r.user_id)},
                                    'approved'
                                )">
                                ✓ قبول التوثيق
                            </button>
                        ` : ""}

                        <button class="danger"
                            onclick="akVerifyDecision(
                                ${Number(r.user_id)},
                                'rejected'
                            )">
                            رفض الطلب
                        </button>

                    ` : ""}

                    ${r.status === "approved" ? `

                        <button class="danger"
                            onclick="akVerifyDecision(
                                ${Number(r.user_id)},
                                'revoked'
                            )">
                            إلغاء التوثيق
                        </button>

                    ` : ""}

                </div>

            `).join("") ||
                "<div class='card'>لا توجد طلبات توثيق</div>"}

        `);
    });
};

function kwAdminDocument(id, kind, label) {

    const url =
        `/api/admin/identity/${Number(id)}/${kind}`;

    return `

        <div class="kw-identity-document">

            <h4>${e(label)}</h4>

            <a href="${url}"
               target="_blank"
               rel="noopener noreferrer">

                مشاهدة الوثيقة

            </a>

        </div>
    `;
}

let kwReviewBusy = false;

akVerifyDecision = async function(id, decision) {

    if (!admin() || kwReviewBusy) return;

    let reason = "";

    if (decision !== "approved") {

        reason = prompt("اكتب سبب القرار:");

        if (!reason || !reason.trim()) return;

        reason = reason.trim();
    }

    if (!confirm("هل أنت متأكد من القرار؟")) return;

    kwReviewBusy = true;

    try {

        const result = await api(
            `/api/admin/verification/${Number(id)}`,
            "PATCH",
            {decision, reason}
        );

        akToast(result.message);

        await akAdminVerification();

    } catch (error) {

        akToast(error.message, true);

    } finally {

        kwReviewBusy = false;
    }
};



// ========================================
// KANANWORK - VERIFICATION GUARD
// ========================================

async function kwCheckVerified() {

    if (!cur) {

        await navigate("login");

        return false;
    }

    try {

        const data = await api("/api/me");

        cur = data.user;

        if (cur.verified && !admin()) {
            return true;
        }

        if (admin()) {

            akToast(
                "هذه العملية غير متاحة لحساب الإدارة",
                true
            );

            return false;
        }

        akToast("يجب توثيق هويتك أولاً", true);

        await akVerificationPage();

        return false;

    } catch (error) {

        akToast(error.message, true);

        return false;
    }
}

const kwIdentityProject = showNewProject;

showNewProject = async function() {

    if (await kwCheckVerified()) {

        return kwIdentityProject();
    }
};

const kwIdentityService = showNewService;

showNewService = async function() {

    if (await kwCheckVerified()) {

        return kwIdentityService();
    }
};

const kwIdentityPortfolio = showPortfolioForm;

showPortfolioForm = async function() {

    if (await kwCheckVerified()) {

        return kwIdentityPortfolio();
    }
};

const kwIdentityOffer = createOffer;

createOffer = async function(event, id) {

    event.preventDefault();

    if (await kwCheckVerified()) {

        return kwIdentityOffer(event, id);
    }
};

const kwIdentityPurchase = kwPurchaseService;

kwPurchaseService = async function(id, price, button) {

    if (await kwCheckVerified()) {

        return kwIdentityPurchase(id, price, button);
    }
};

const kwIdentityWalletRequest = akRequest;

akRequest = async function(type) {

    if (type === "withdraw") {

        if (!(await kwCheckVerified())) return;
    }

    return kwIdentityWalletRequest(type);
};

async function kwPreviewOfferImage(input) {

    const preview =
        document.getElementById("kwOfferPreview");

    preview.hidden = true;
    preview.removeAttribute("src");

    try {

        const image = await readImage("kwOfferImage");

        if (image && preview.isConnected) {
            preview.src = image;
            preview.hidden = false;
        }

    } catch (error) {

        input.value = "";

        akToast(error.message, true);
    }
}


async function kwAddOffer(id) {

    if (!cur) {

        kwPendingDestination = () => kwAddOffer(id);

        return navigate("login");
    }

    if (!freelancer()) {

        return akToast(
            "هذا الحساب لا يستطيع تقديم العروض",
            true
        );
    }

    if (!(await kwCheckVerified())) return;

    await openProject(id);

    const form = document.getElementById("offerForm");

    if (!form) {

        return akToast(
            "المشروع مغلق أو قدمت عرضاً مسبقاً",
            true
        );
    }
document.getElementById("kwOfferCard").hidden = false;

    form.scrollIntoView({
        behavior: "smooth",
        block: "center"
    });

    form.querySelector("input")?.focus({
        preventScroll: true
    });
}



if (["/terms", "/privacy", "/instructions"].includes(kwLegalPath)) {
    kwLegalPage(kwLegalPath.slice(1));
} else {
    start();
}

