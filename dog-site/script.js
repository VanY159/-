/* ==========================================================
   НАЛАШТУВАННЯ ПІД КЛІЄНТА
   Змініть ці дані — і назва, телефон, адреса, пошта оновляться
   на всьому сайті. Заявки можна надсилати в Telegram-бота:
   вкажіть адресу свого обробника в FORM_ENDPOINT (див. README).
   ========================================================== */
const CONFIG = {
  brand: "Хвіст Трубою",
  phone: "+38 (067) 000-00-00",
  email: "hello@example.com",
  address: "Київ, вул. Собача Стежка, 12",
  FORM_ENDPOINT: "" // напр. "https://your-worker.workers.dev/lead" — порожньо = демо-режим
};

document.documentElement.classList.remove("no-js");

/* ---------- Підстановка даних бренду ---------- */
(function applyConfig() {
  const tel = "tel:" + CONFIG.phone.replace(/[^\d+]/g, "");
  document.querySelectorAll("[data-brand]").forEach(el => (el.textContent = CONFIG.brand));
  document.querySelectorAll("[data-phone]").forEach(el => (el.textContent = CONFIG.phone));
  document.querySelectorAll("[data-phone-link]").forEach(el => (el.href = tel));
  document.querySelectorAll("[data-email]").forEach(el => (el.textContent = CONFIG.email));
  document.querySelectorAll("[data-email-link]").forEach(el => (el.href = "mailto:" + CONFIG.email));
  document.querySelectorAll("[data-address]").forEach(el => (el.textContent = CONFIG.address));
  document.querySelectorAll("[data-year]").forEach(el => (el.textContent = new Date().getFullYear()));
  const map = document.querySelector(".map__link");
  if (map) map.href = "https://maps.google.com/?q=" + encodeURIComponent(CONFIG.address);
})();

/* ---------- Навігація ---------- */
const nav = document.querySelector(".nav");
const burger = document.querySelector(".burger");
const menu = document.getElementById("menu");
const floating = document.querySelector(".floating-cta");

burger.addEventListener("click", () => {
  const open = burger.getAttribute("aria-expanded") === "true";
  burger.setAttribute("aria-expanded", String(!open));
  burger.setAttribute("aria-label", open ? "Відкрити меню" : "Закрити меню");
  menu.classList.toggle("is-open", !open);
});
menu.querySelectorAll("a").forEach(a =>
  a.addEventListener("click", () => {
    burger.setAttribute("aria-expanded", "false");
    menu.classList.remove("is-open");
  })
);

const booking = document.getElementById("booking");
function onScroll() {
  const y = window.scrollY;
  nav.classList.toggle("is-scrolled", y > 10);
  const b = booking.getBoundingClientRect();
  const nearForm = b.top < window.innerHeight && b.bottom > 0;
  floating.classList.toggle("is-visible", y > 600 && !nearForm);
}
window.addEventListener("scroll", onScroll, { passive: true });
onScroll();

/* Активний пункт меню */
const links = [...menu.querySelectorAll("a")];
const spy = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (!e.isIntersecting) return;
    links.forEach(l => l.classList.toggle("is-active", l.hash === "#" + e.target.id));
  });
}, { rootMargin: "-45% 0px -50% 0px" });
links.forEach(l => { const s = document.querySelector(l.hash); if (s) spy.observe(s); });

/* ---------- Поява блоків при прокрутці ---------- */
const revealer = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add("is-in"); revealer.unobserve(e.target); }
  });
}, { threshold: 0.12 });
document.querySelectorAll(".reveal").forEach((el, i) => {
  const siblings = el.parentElement.querySelectorAll(":scope > .reveal");
  if (siblings.length > 1) el.style.transitionDelay = ([...siblings].indexOf(el) % 4) * 90 + "ms";
  revealer.observe(el);
});

/* ---------- Лічильники ---------- */
const counter = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (!e.isIntersecting) return;
    const el = e.target, target = +el.dataset.count, start = performance.now(), dur = 1600;
    const tick = now => {
      const p = Math.min((now - start) / dur, 1);
      const v = Math.round(target * (1 - Math.pow(1 - p, 3)));
      el.textContent = v.toLocaleString("uk-UA") + (p === 1 && target > 100 ? "+" : "");
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    counter.unobserve(el);
  });
}, { threshold: 0.6 });
document.querySelectorAll("[data-count]").forEach(el => counter.observe(el));

/* ---------- Перемикач цін ---------- */
document.querySelectorAll(".toggle__btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const period = btn.dataset.period;
    document.querySelectorAll(".toggle__btn").forEach(b => {
      const on = b === btn;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", String(on));
    });
    document.querySelectorAll(".plan__price b").forEach(b => {
      b.textContent = b.dataset[period];
      b.classList.remove("is-changing"); void b.offsetWidth; b.classList.add("is-changing");
    });
    document.querySelectorAll("[data-label]").forEach(s => (s.textContent = period === "month" ? "/ міс" : "/ пакет"));
  });
});

/* Кнопка «Обрати» підставляє пакет у форму */
document.querySelectorAll("[data-plan]").forEach(a => {
  a.addEventListener("click", () => {
    const sel = document.querySelector('select[name="service"]');
    sel.value = `Пакет «${a.dataset.plan}»`;
  });
});

/* ---------- Слайдер відгуків ---------- */
(function slider() {
  const track = document.querySelector(".slider__track");
  const slides = track.children.length;
  const dots = document.querySelector(".slider__dots");
  let i = 0, timer;
  for (let n = 0; n < slides; n++) {
    const d = document.createElement("button");
    d.setAttribute("aria-label", `Відгук ${n + 1}`);
    d.addEventListener("click", () => go(n));
    dots.appendChild(d);
  }
  function go(n) {
    i = (n + slides) % slides;
    track.style.transform = `translateX(-${i * 100}%)`;
    [...dots.children].forEach((d, k) => d.classList.toggle("is-active", k === i));
    clearInterval(timer);
    timer = setInterval(() => go(i + 1), 7000);
  }
  document.querySelectorAll(".slider__btn").forEach(b => b.addEventListener("click", () => go(i + +b.dataset.dir)));
  let x0 = null;
  track.addEventListener("touchstart", e => (x0 = e.touches[0].clientX), { passive: true });
  track.addEventListener("touchend", e => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 40) go(i + (dx < 0 ? 1 : -1));
    x0 = null;
  });
  go(0);
})();

/* ---------- FAQ: відкрито лише одне питання ---------- */
document.querySelectorAll(".faq details").forEach(d => {
  d.addEventListener("toggle", () => {
    if (d.open) document.querySelectorAll(".faq details").forEach(o => o !== d && (o.open = false));
  });
});

/* ---------- Форма запису ---------- */
(function form() {
  const f = document.getElementById("booking-form");
  const msg = f.querySelector(".form__msg");
  const date = f.querySelector('input[name="date"]');
  date.min = new Date().toISOString().slice(0, 10);

  const phone = f.querySelector('input[name="phone"]');
  phone.addEventListener("input", () => { phone.value = phone.value.replace(/[^\d+()\s-]/g, ""); });

  function validate() {
    let ok = true;
    f.querySelectorAll(".is-invalid").forEach(el => el.classList.remove("is-invalid"));
    ["name", "dog"].forEach(n => {
      const el = f.elements[n];
      if (el.value.trim().length < 2) { el.classList.add("is-invalid"); ok = false; }
    });
    if (phone.value.replace(/\D/g, "").length < 10) { phone.classList.add("is-invalid"); ok = false; }
    const agree = f.elements.agree;
    if (!agree.checked) { agree.closest("label").classList.add("is-invalid"); ok = false; }
    return ok;
  }

  f.addEventListener("submit", async e => {
    e.preventDefault();
    msg.className = "form__msg";
    if (!validate()) {
      msg.textContent = "Будь ласка, перевірте виділені поля.";
      msg.classList.add("is-err");
      f.querySelector(".is-invalid")?.focus?.();
      return;
    }
    const data = Object.fromEntries(new FormData(f));
    const btn = f.querySelector('button[type="submit"]');
    btn.disabled = true; btn.textContent = "Надсилаємо…";
    try {
      if (CONFIG.FORM_ENDPOINT) {
        const r = await fetch(CONFIG.FORM_ENDPOINT, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data)
        });
        if (!r.ok) throw new Error(r.status);
      } else {
        await new Promise(r => setTimeout(r, 700)); // демо-режим
      }
      msg.textContent = `Дякуємо, ${data.name}! Передзвонимо найближчим часом, щоб записати ${data.dog} 🐾`;
      msg.classList.add("is-ok");
      f.reset();
    } catch {
      msg.textContent = `Не вдалося надіслати. Зателефонуйте нам: ${CONFIG.phone}`;
      msg.classList.add("is-err");
    } finally {
      btn.disabled = false; btn.textContent = "Надіслати заявку";
    }
  });
})();
