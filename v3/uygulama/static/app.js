// Yaprak Lab sunum arayuzu. Ekrandaki her sayi ya o anda modelden (/api/analiz) ya da projenin
// degerlendirme dosyalarindan (/api/sonuclar) gelir; metinlerin icine sayi gomulmez.
const $ = s => document.querySelector(s);
const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
const sayi = (v, d = 0) => { const n = parseFloat(v); return isNaN(n) ? "–" : (n + (n < 0 ? -1e-9 : 1e-9)).toFixed(d).replace(".", ","); };
const yuzde = (p, d = 0) => "%" + sayi(p * 100, d);
const ilk = v => parseFloat(String(v ?? "").split("+/-")[0]);
const ikinci = v => parseFloat(String(v ?? "").split("+/-")[1]);
const RENK = { M1_Baseline: "var(--m1)", M2_BgAug: "var(--m2)", M3_CBAM: "var(--m3)", M4_CBAM_BgAug: "var(--m4)" };
const ANA = ["M1_Baseline", "M2_BgAug"], DIGER = ["M3_CBAM", "M4_CBAM_BgAug"];

const S = { d: null, kaynak: null, kaynakAd: "", sekme: "lab", test: "yok", doku: 0, son: null, sonuclar: null, metrik: "Acc" };
const model = k => S.d.modeller.find(m => m.key === k);
const sinif = i => S.d.siniflar[i];

async function api(yol, govde) {
  const r = await fetch(yol, govde ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(govde) } : {});
  if (!r.ok) { let m = r.statusText; try { m = (await r.json()).detail || m; } catch {} throw new Error(m); }
  return r.json();
}

/* =============================================================== gezinme, tema, sunum modu */
const BOLUMLER = ["sorun", "dene", "bulgular", "hakkinda"];
function git() {
  const v = BOLUMLER.includes(location.hash.slice(1)) ? location.hash.slice(1) : "sorun";
  document.querySelectorAll(".bolum").forEach(b => b.classList.toggle("on", b.id === "v-" + v));
  document.querySelectorAll("#nav a").forEach(a => { a.classList.toggle("on", a.dataset.v === v); a.toggleAttribute("aria-current", a.dataset.v === v); });
  if (v === "bulgular" && !S.bulgularHazir && S.d) sonuclariYukle(false);
  if (v === "dene" && !S.son && S.d && S.d.hazir) { if (!S.kaynak) { if (S.vitrin) vitrinUygula(); else varsayilanKaynak(); } calistir(); }
  window.scrollTo({ top: 0 });
}
addEventListener("hashchange", git);

const tema = localStorageOku("tema") || "acik";
document.documentElement.dataset.tema = tema;
$("#tTema").onclick = () => {
  const t = document.documentElement.dataset.tema === "koyu" ? "acik" : "koyu";
  document.documentElement.dataset.tema = t; localStorageYaz("tema", t);
};
$("#tSunum").onclick = () => {
  const on = document.documentElement.classList.toggle("sunum");
  $("#tSunum").setAttribute("aria-pressed", on);
};
addEventListener("keydown", e => {
  if (!document.documentElement.classList.contains("sunum") || e.target.closest("input,textarea,select")) return;
  const i = BOLUMLER.indexOf(location.hash.slice(1) || "sorun");
  if (e.key === "ArrowRight" && i < BOLUMLER.length - 1) location.hash = BOLUMLER[i + 1];
  if (e.key === "ArrowLeft" && i > 0) location.hash = BOLUMLER[i - 1];
});
function localStorageOku(k) { try { return localStorage.getItem("yl-" + k); } catch { return null; } }
function localStorageYaz(k, v) { try { localStorage.setItem("yl-" + k, v); } catch {} }

/* =============================================================== baslangic */
async function basla() {
  try { S.d = await api("/api/durum"); }
  catch { $("#uyari").hidden = false; $("#uyari").innerHTML = `<div><b>Sunucuya ulaşılamadı</b><p>Terminalde <code>python app.py</code> çalışıyor mu?</p></div>`; return; }
  if (S.d.uyarilar.length) { $("#uyari").hidden = false; $("#uyari").innerHTML = `<div><b>Dikkat</b>${S.d.uyarilar.map(u => `<p>${u}</p>`).join("")}</div>`; }
  testleriCiz(); galeriCiz(); hakkindaCiz();
  git();
  if (S.d.hazir) vitrinBekle(); else $("#vBekle").textContent = "Model dosyaları yüklenemedi.";
  // acilis ekranindaki iki buyuk sayi da CSV'den
  sonuclariYukle(true);
}

/* =============================================================== 1. sorun (vitrin) */
async function vitrinBekle() {
  let v = { durum: "hesaplaniyor" };
  for (let i = 0; i < 120 && v.durum === "hesaplaniyor"; i++) {
    try { v = await api("/api/vitrin"); } catch { break; }
    if (v.durum === "hesaplaniyor") await new Promise(r => setTimeout(r, 1000));
  }
  const ornek = v.durum === "hazir" ? v.ornek : (S.d.ornekler.find(o => o.kaynak === "lab") || {}).id;
  const doku = v.durum === "hazir" ? v.doku : 0;
  if (!ornek) return;
  S.vitrin = { ornek, doku, secildi: v.durum === "hazir" };
  const r = await api("/api/analiz", { ornek, test: "zemin", doku });
  const m1 = r.modeller.find(m => m.key === "M1_Baseline"), m2 = r.modeller.find(m => m.key === "M2_BgAug");
  $("#vOnce").src = r.once; $("#vSonra").src = r.sonra;
  const kutu = (m, t) => {
    const ok = m[t].sinif === r.gercek;
    return `<div class="cevap"><span class="kim"><span class="nokta" style="background:${RENK[m.key]}"></span>${model(m.key).ad}</span>
      <span class="ne"><span class="rozet ${ok ? "iyi" : "kotu"}">${ok ? "✓" : "✗"}</span>${sinif(m[t].sinif)} <small class="not">${yuzde(m[t].guven)}</small></span></div>`;
  };
  $("#vCevap1").innerHTML = kutu(m1, "once") + kutu(m2, "once");
  $("#vCevap2").innerHTML = kutu(m1, "sonra") + kutu(m2, "sonra");
  const degisti = m1.sonra.sinif !== m1.once.sinif, m2korudu = m2.sonra.sinif === m2.once.sinif;
  $("#vMetin").textContent = degisti
    ? `Yaprak aynı, hastalık aynı. Değişen tek şey zemin. Ama normal model fikrini değiştirdi: "${sinif(m1.once.sinif)}" derken "${sinif(m1.sonra.sinif)}" dedi.`
    : `Yaprak aynı, değişen tek şey zemin.`;
  $("#vMetin2").textContent = degisti
    ? `Demek ki normal model kararını yaprağa değil, fotoğrafın arka planına bakarak veriyor. ${m2korudu ? "Bizim çözümümüz ise iki durumda da aynı cevabı verdi." : ""}`
    : `Bu örnekte iki model de fikrini korudu. "Kendin dene" bölümünde başka yaprak ve zeminleri deneyebilirsiniz.`;
  $("#vKaynak").textContent = S.vitrin.secildi
    ? `Bu örnek elle seçilmedi: uygulama açılırken modellerin hiç görmediği ${S.d.ornekler.filter(o => o.kaynak === "lab").length} test fotoğrafını ${S.d.dokular.length} zeminde denedi ve farkın en net olduğu örneği seçti. Tahminler şu an canlı hesaplandı.`
    : `Tahminler şu an canlı hesaplandı.`;
  $("#vBekle").hidden = true; $("#vIc").hidden = false;
}
function vitrinUygula() {
  const o = S.d.ornekler.find(x => x.id === S.vitrin.ornek); if (!o) return;
  S.sekme = o.kaynak; S.test = "zemin"; S.doku = S.vitrin.doku; galeriCiz(); kaynakSec({ ornek: o.id }, o); testleriCiz(); S.son = null;
}
$("#vDene").onclick = () => { if (S.vitrin) vitrinUygula(); };

/* =============================================================== 2. dene: kaynak */
function varsayilanKaynak() { const o = S.d.ornekler.find(x => x.kaynak === S.sekme); if (o) kaynakSec({ ornek: o.id }, o); }
function kaynakSec(k, o) {
  S.kaynak = k;
  S.kaynakAd = o ? `${sinif(o.sinif)} · ${o.kaynak === "lab" ? "laboratuvar" : "tarla"}` : k.ad || "Senin fotoğrafın";
  document.querySelectorAll("#galeri button").forEach(b => b.setAttribute("aria-pressed", o && b.dataset.id === o.id));
}
function galeriCiz() {
  const g = $("#galeri"); g.innerHTML = "";
  $("#kaynakSek").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.s === S.sekme));
  $("#kaynakNot").textContent = S.sekme === "lab"
    ? "Laboratuvar fotoğrafları. Modeller bunları eğitimde hiç görmedi."
    : "Gerçek tarla fotoğrafları. Modeller hiç tarla fotoğrafı görmedi; burada hepsi zorlanır.";
  S.d.ornekler.filter(o => o.kaynak === S.sekme).sort((a, b) => a.sinif - b.sinif || a.id.localeCompare(b.id)).forEach(o => {
    const b = el("button", "", `<img src="/ornekler/${o.dosya}" alt="${sinif(o.sinif)}" loading="lazy">`);
    b.dataset.id = o.id; b.title = sinif(o.sinif);
    b.setAttribute("aria-pressed", S.kaynak && S.kaynak.ornek === o.id);
    b.onclick = () => { kaynakSec({ ornek: o.id }, o); calistir(); };
    g.append(b);
  });
}
$("#kaynakSek").onclick = e => { const b = e.target.closest("button"); if (b) { S.sekme = b.dataset.s; galeriCiz(); } };

function dosyaOku(f) {
  if (!f || !f.type.startsWith("image/")) return;
  const r = new FileReader(); r.onload = () => { kaynakSec({ resim: r.result, ad: f.name }); location.hash = "dene"; calistir(); }; r.readAsDataURL(f);
}
$("#dosya").onchange = e => { dosyaOku(e.target.files[0]); e.target.value = ""; };
addEventListener("dragover", e => e.preventDefault());
addEventListener("drop", e => { e.preventDefault(); dosyaOku(e.dataTransfer.files[0]); });

let akis = null;
$("#tKamera").onclick = async () => {
  $("#dKamera").showModal();
  try { akis = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 960 } }); $("#video").srcObject = akis; $("#kameraNot").textContent = "Yaprağı kadrajın ortasına alın."; }
  catch { $("#kameraNot").textContent = "Kameraya erişilemedi."; }
};
function kameraKapat() { if (akis) { akis.getTracks().forEach(t => t.stop()); akis = null; } }
$("#dKamera").addEventListener("close", kameraKapat);
document.querySelectorAll("[data-kapat]").forEach(b => b.onclick = () => b.closest("dialog").close());
$("#tCek").onclick = () => {
  const v = $("#video"); if (!v.videoWidth) return;
  const k = Math.min(v.videoWidth, v.videoHeight), c = document.createElement("canvas"); c.width = c.height = k;
  c.getContext("2d").drawImage(v, (v.videoWidth - k) / 2, (v.videoHeight - k) / 2, k, k, 0, 0, k, k);
  $("#dKamera").close(); kaynakSec({ resim: c.toDataURL("image/jpeg", .92), ad: "Kamera fotoğrafı" }); calistir();
};

/* =============================================================== 2. dene: degisiklik secenekleri */
const IKON = {
  yok: '<svg viewBox="0 0 24 24"><path d="M4 5h16v14H4z M4 15l4-4 4 4 3-3 5 5"/></svg>',
  zemin: '<svg viewBox="0 0 24 24"><path d="M3 17h18 M3 21h18 M12 14c-3-1-5-4-4-9 4 0 6 3 4 9z"/></svg>',
  sadece_yaprak: '<svg viewBox="0 0 24 24"><path d="M5 19C5 10 10 5 19 5c0 9-5 14-14 14z M5 19l7-7"/></svg>',
  yaprak_sil: '<svg viewBox="0 0 24 24"><path d="M5 19C5 10 10 5 19 5c0 9-5 14-14 14z" stroke-dasharray="3 3"/><path d="M4 4l16 16"/></svg>',
  kotu: '<svg viewBox="0 0 24 24"><path d="M4 8h4l2-3h4l2 3h4v11H4z M9 13h6"/></svg>',
};
const SECENEK = [
  { id: "yok", ad: "Hiçbir şey değiştirme", acik: "Fotoğraf olduğu gibi." },
  { id: "zemin", ad: "Zemini değiştir", acik: "Yaprak kesilip başka bir zeminin üstüne konur. Hastalık aynı kalır." },
  { id: "sadece_yaprak", ad: "Sadece yaprak kalsın", acik: "Arka plan düz griyle boyanır." },
  { id: "yaprak_sil", ad: "Yaprağı sil", acik: "Yaprak ve şekli tamamen silinir, sadece zemin kalır. Model emin olmamalı." },
  { id: "kotu", ad: "Kötü çekim", acik: "Fotoğraf karanlık ya da bulanık çekilmiş gibi.", alt: ["karanlik", "bulanik"] },
];
const grubu = t => (t === "karanlik" || t === "bulanik") ? "kotu" : t;
function testleriCiz() {
  const k = $("#testler"); k.innerHTML = "";
  SECENEK.forEach(s => {
    const secili = grubu(S.test) === s.id;
    const b = el("div", "secenek");
    b.setAttribute("role", "radio"); b.setAttribute("aria-checked", secili); b.tabIndex = 0;
    b.innerHTML = `<span class="bas">${IKON[s.id]}${s.ad}</span><span class="acik">${s.acik}</span>`;
    const sec = () => { if (grubu(S.test) === s.id) return; S.test = s.alt ? s.alt[0] : s.id; testleriCiz(); calistir(); };
    b.onclick = e => { if (!e.target.closest(".alt-secim")) sec(); };
    b.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sec(); } };
    if (secili && s.id === "zemin") {
      const a = el("div", "alt-secim");
      S.d.dokular.forEach(d => {
        const t = el("button", "", `<img src="/${d.dosya}" alt="">${d.ad}`);
        t.setAttribute("aria-pressed", d.i === S.doku);
        t.onclick = () => { S.doku = d.i; testleriCiz(); calistir(); };
        a.append(t);
      });
      b.append(a);
    }
    if (secili && s.alt) {
      const a = el("div", "alt-secim");
      [["karanlik", "Karanlık"], ["bulanik", "Bulanık"]].forEach(([id, ad]) => {
        const t = el("button", "yazi", ad); t.setAttribute("aria-pressed", S.test === id);
        t.onclick = () => { S.test = id; testleriCiz(); calistir(); };
        a.append(t);
      });
      b.append(a);
    }
    k.append(b);
  });
}

/* =============================================================== 2. dene: analiz */
let sira = 0;
async function calistir() {
  if (!S.kaynak || !S.d.hazir) return;
  const no = ++sira;
  document.querySelectorAll(".model").forEach(m => m.classList.add("yukleniyor"));
  if (!S.son) { $("#anaModeller").innerHTML = `<div class="kart" style="padding:40px;text-align:center;grid-column:1/-1"><span class="donen"></span>Modeller hesaplıyor…</div>`; }
  try {
    const r = await api("/api/analiz", { ...S.kaynak, test: S.test, doku: S.doku });
    if (no !== sira) return;
    S.son = r; sonucCiz();
  } catch (e) {
    if (no === sira) $("#anaModeller").innerHTML = `<div class="kart" style="padding:24px;grid-column:1/-1">Bir hata oldu: ${e.message}</div>`;
  }
}

const SONRA_AD = { yok: "Değişiklik yok", zemin: "Zemin değişti", sadece_yaprak: "Sadece yaprak", yaprak_sil: "Yaprak silindi", karanlik: "Karanlık", bulanik: "Bulanık" };
function sonucCiz() {
  const r = S.son;
  $("#dOnce").src = r.once; $("#dSonra").src = r.sonra;
  $("#dSonraAd").textContent = "Sonra · " + SONRA_AD[r.test];
  const doku = r.test === "zemin" ? S.d.dokular[S.doku] : null;
  const ack = {
    yok: ["Fotoğraf olduğu gibi.", "Bir değişiklik seçin: modeller fikrini değiştirecek mi?"],
    zemin: [`Zemin "${doku ? doku.ad.toLowerCase() : ""}" yapıldı.`, "Yaprak ve hastalık aynı. Yaprağa bakan bir model aynı cevabı vermeli."],
    sadece_yaprak: ["Arka plan griyle boyandı.", "Hastalık yaprakta olduğu için cevap değişmemeli."],
    yaprak_sil: ["Yaprak tamamen silindi, sadece zemin kaldı.", "Görüntüde hastalık yok. Bir model hâlâ eminse kararını zeminden veriyordur."],
    karanlik: ["Fotoğraf karartıldı.", "Kötü ışıkta da aynı cevabı vermeli."],
    bulanik: ["Fotoğraf bulanıklaştırıldı.", "Odak kaçsa da aynı cevabı vermeli."],
  }[r.test];
  $("#dAciklama").innerHTML = `<b>${ack[0]}</b>${ack[1]}${r.maske_kaynak === "otomatik" && r.test !== "yok" && r.test !== "karanlik" && r.test !== "bulanik" ? " <br><small>Bu fotoğrafta yaprak otomatik ayrıldı; kalabalık fotoğraflarda yaklaşık olabilir.</small>" : ""}`;
  kartlariCiz($("#anaModeller"), ANA);
  kartlariCiz($("#digerModeller"), DIGER);
  isiUygula();
}

function hukum(r, m) {
  const ad = sinif(m.sonra.sinif), g = yuzde(m.sonra.guven);
  if (r.test === "yaprak_sil") {
    return m.sonra.guven >= .6
      ? { iyi: false, b: "Zemine bakıyor", p: `Görüntüde yaprak yok ama yine de ${g} emin: "${ad}". Kararını zeminden veriyor.` }
      : { iyi: true, b: "Doğru davranış", p: `Yaprak yokken emin değil (en yüksek ihtimal ${g}).` };
  }
  if (r.test === "yok") {
    if (r.gercek == null) return { iyi: null, b: "Tahmin", p: `${g} eminlikle "${ad}".` };
    return m.sonra.sinif === r.gercek ? { iyi: true, b: "Doğru bildi", p: `Gerçek sınıf: ${sinif(r.gercek)}.` } : { iyi: false, b: "Yanlış bildi", p: `Gerçek sınıf: ${sinif(r.gercek)}.` };
  }
  if (m.sonra.sinif !== m.once.sinif) {
    return { iyi: false, b: "Fikrini değiştirdi", p: r.test === "zemin" || r.test === "sadece_yaprak" ? "Yaprak aynı, değişen sadece zemin. Demek ki zemine bakıyor." : "Çekim koşulu değişince cevabı da değişti." };
  }
  return { iyi: true, b: "Fikrini korudu", p: r.test === "zemin" || r.test === "sadece_yaprak" ? "Zemin değişse de aynı cevap: yaprağa bakıyor." : "Çekim koşuluna rağmen aynı cevap." };
}

function kartlariCiz(kutu, anahtarlar) {
  const r = S.son; kutu.innerHTML = "";
  anahtarlar.forEach(k => {
    const m = r.modeller.find(x => x.key === k), b = model(k), h = hukum(r, m);
    const kart = el("article", "kart model");
    const rol = k === "M2_BgAug" ? `<span class="rol" style="color:var(--m2)">${b.rol}</span>` : k === "M1_Baseline" ? `<span class="rol" style="color:var(--m1)">${b.rol}</span>` : "";
    const degisti = r.test !== "yok";
    const seedler = Object.entries(m.seedler), ayni = seedler.filter(([, v]) => v === m.sonra.sinif).length;
    const yaprakYok = r.test === "yaprak_sil";
    kart.innerHTML = `
      <div class="model-bas"><span class="nokta" style="background:${RENK[k]}"></span><h3>${b.ad} <span class="kod">${b.kisa}</span></h3>${rol}</div>
      <div class="foto"><img src="${r.sonra}" alt=""><img class="isi" src="${m.isi}" alt="${b.ad} ısı haritası"></div>
      <div class="model-govde">
        <div class="tahminler">
          ${degisti ? `<div><span class="e">Önce</span><span class="s">${sinif(m.once.sinif)}</span><span class="g">${yuzde(m.once.guven)}</span></div>` : ""}
          <div class="son"><span class="e">${degisti ? "Sonra" : "Cevap"}</span><span class="s">${sinif(m.sonra.sinif)}</span><span class="g">${yuzde(m.sonra.guven)}</span></div>
        </div>
        <div class="hukum ${h.iyi === true ? "iyi" : h.iyi === false ? "kotu" : ""}">${h.iyi != null ? `<span class="rozet ${h.iyi ? "iyi" : "kotu"}">${h.iyi ? "✓" : "✗"}</span>` : ""}<div><b>${h.b}</b><p>${h.p}</p></div></div>
        ${seedler.length > 1 ? `<div class="seedler" title="Aynı model 3 kez sıfırdan eğitildi. Kaçı aynı cevabı veriyor?">${seedler.map(([, v]) => `<i class="${v === m.sonra.sinif ? "ayni" : ""}"></i>`).join("")}<span>${seedler.length} tekrarın ${ayni}'${ayni === 3 ? "ünde" : ayni === 2 ? "sinde" : "inde"} aynı cevap</span></div>` : ""}
        <details class="detay"><summary>Ayrıntılar</summary><div class="detay-ic">
          ${yaprakYok ? "" : `<div class="odak"><span>Isı haritasının yaprağa düşen payı</span><b>%${sayi(m.odak)}</b><div class="cubuk"><i style="width:${m.odak}%;background:${RENK[k]}"></i><em style="left:${r.yaprak_alani}%" title="Yaprağın fotoğrafta kapladığı alan"></em></div><span class="not" style="grid-column:1/-1">Kesik çizgi yaprağın fotoğrafta kapladığı alan (%${sayi(r.yaprak_alani)}). Rastgele bakan bir model bu kadar alır.</span></div>`}
          <div>${m.olasiliklar.map((o, i) => `<div class="ol ${i === 0 ? "ilk" : ""}"><span>${sinif(o.sinif)}</span><span class="cubuk"><i style="width:${o.p * 100}%;${i === 0 ? `background:${RENK[k]}` : ""}"></i></span><span>${yuzde(o.p)}</span></div>`).join("")}</div>
          ${m.dikkat ? `<div class="dikkat"><div class="foto"><img src="${r.sonra}" alt=""><img src="${m.dikkat.resim}" alt="Dikkat modülünün ağırlık haritası"></div><span>Dikkat modülünün haritası. Gerçek değerler ${sayi(m.dikkat.min, 2)} ile ${sayi(m.dikkat.max, 2)} arasında, yani her yere neredeyse aynı ağırlığı veriyor. Modülün çıktıya katkısı ${b.alpha != null ? "%" + sayi(b.alpha * 100) : "–"}.</span></div>` : ""}
        </div></details>
      </div>`;
    kutu.append(kart);
  });
}

function isiUygula() { document.querySelectorAll(".modeller").forEach(k => k.classList.toggle("isi-acik", $("#isiAc").checked)); }
$("#isiAc").onchange = isiUygula;
$("#tDiger").onclick = () => {
  const ac = $("#digerKutu").hidden; $("#digerKutu").hidden = !ac;
  $("#tDiger").setAttribute("aria-expanded", ac);
  $("#tDiger span").textContent = ac ? "Diğer denemeleri gizle" : "Diğer denemeleri göster: dikkat modüllü 2 model";
};

/* =============================================================== 3. bulgular */
async function sonuclariYukle(sadeceAcilis) {
  if (!S.sonuclar) { try { S.sonuclar = await api("/api/sonuclar"); } catch { return; } }
  const R = S.sonuclar;
  if (!R.kosullar) { if (!sadeceAcilis) $("#bulgular").innerHTML = `<p class="not">Sonuç dosyası bulunamadı (${R.klasor}).</p>`; return; }
  const kos = (k, c) => R.kosullar.find(r => r.Key === k && r.Condition === c) || {};
  const acc = (k, c) => parseFloat(kos(k, c).Acc_mean), sd = (k, c) => parseFloat(kos(k, c).Acc_std);
  $("#sLab").textContent = "%" + sayi(acc("M1_Baseline", "PV_Orig"));
  $("#sTarla").textContent = "%" + sayi(acc("M1_Baseline", "PlantDoc_All"));
  if (sadeceAcilis) return;
  S.bulgularHazir = true;
  bulgulariCiz(acc, sd); tabloCiz(); egriCiz(); xaiCiz(); hakkindaCiz();
}

function cubuk(ad, renk, deger, std, enFazla = 100, birim = "%", soluk = false) {
  const w = Math.max(0, Math.min(100, deger / enFazla * 100));
  return `<div class="cb ${soluk ? "soluk" : ""}"><span class="ad"><span class="nokta" style="background:${renk}"></span>${ad}</span>
    <span class="yol"><i style="width:${w}%;background:${renk}"></i></span>
    <span class="d">${birim === "%" ? "%" + sayi(deger) : sayi(deger, 2)}${isNaN(std) ? "" : `<small>±${sayi(std, 1)}</small>`}</span></div>`;
}

function bulgulariCiz(acc, sd) {
  const R = S.sonuclar, oz = R.ozet || [], ref = R.referans || {};
  const ozr = k => oz.find(r => r.Model.startsWith(model(k).kisa)) || {};
  const odak = k => ilk(ozr(k)["Leaf Focus (%)"]), odakSd = k => ikinci(ozr(k)["Leaf Focus (%)"]);
  const sil = k => ilk(ozr(k)["Del Gain (Rand-CAM)"]);
  const ad = k => model(k).ad, R1 = RENK.M1_Baseline, R2 = RENK.M2_BgAug, R3 = RENK.M3_CBAM;
  const tekrar = (ref.seedler || []).length || 3;
  $("#bGiris").textContent = `Her model ${tekrar} kez sıfırdan eğitildi. Aşağıdaki değerler ${tekrar} tekrarın ortalamasıdır, küçük sayı tekrarlar arasındaki sapmadır.`;
  const kaynak = `<p class="kaynak">Kaynak: eval_3seed_summary.csv</p>`;
  const b = [];
  b.push(`<article class="kart bulgu"><span class="no">1</span><h3>Normal model laboratuvarda neredeyse kusursuz, tarlada ise çöküyor.</h3>
    <p class="acik">Aynı model, aynı hastalıklar. Tek fark fotoğrafın nerede çekildiği.</p>
    <div class="cubuklar">${cubuk("Laboratuvar", R1, acc("M1_Baseline", "PV_Orig"), sd("M1_Baseline", "PV_Orig"))}${cubuk("Tarla", R1, acc("M1_Baseline", "PlantDoc_All"), sd("M1_Baseline", "PlantDoc_All"))}</div>${kaynak}</article>`);
  b.push(`<article class="kart bulgu"><span class="no">2</span><h3>Arka plan silinince normal model çöküyor, bizim çözüm çökmüyor.</h3>
    <p class="acik">Sadece yaprak bırakıldığında doğru bilme oranı. Hastalık yaprakta, yani iyi bir model burada da bilmeli.</p>
    <div class="cubuklar">${["M1_Baseline", "M2_BgAug", "M3_CBAM", "M4_CBAM_BgAug"].map(k => cubuk(ad(k), RENK[k], acc(k, "PV_LeafOnly"), sd(k, "PV_LeafOnly"), 100, "%", DIGER.includes(k))).join("")}</div>${kaynak}</article>`);
  b.push(`<article class="kart bulgu"><span class="no">3</span><h3>Dikkat modülü işe yaramadı.</h3>
    <p class="acik">Modele "nereye bakacağını öğren" diye dikkat modülü ekledik. Sonuçlar normal modelle neredeyse aynı.</p>
    <div class="cubuklar">
      <p class="grup-bas">Sadece yaprak kalınca</p>${cubuk(ad("M1_Baseline"), R1, acc("M1_Baseline", "PV_LeafOnly"), sd("M1_Baseline", "PV_LeafOnly"))}${cubuk(ad("M3_CBAM"), R3, acc("M3_CBAM", "PV_LeafOnly"), sd("M3_CBAM", "PV_LeafOnly"))}
      <p class="grup-bas">Tarla</p>${cubuk(ad("M1_Baseline"), R1, acc("M1_Baseline", "PlantDoc_All"), sd("M1_Baseline", "PlantDoc_All"))}${cubuk(ad("M3_CBAM"), R3, acc("M3_CBAM", "PlantDoc_All"), sd("M3_CBAM", "PlantDoc_All"))}
    </div>${kaynak}</article>`);
  b.push(`<article class="kart bulgu"><span class="no">4</span><h3>Eğitimde zemini değiştirmek işe yaradı.</h3>
    <p class="acik">Bizim çözüm tarlada daha iyi ve ısı haritası artık gerçekten yaprağı gösteriyor.</p>
    <div class="cubuklar">
      <p class="grup-bas">Tarla doğruluğu</p>${cubuk(ad("M1_Baseline"), R1, acc("M1_Baseline", "PlantDoc_All"), sd("M1_Baseline", "PlantDoc_All"))}${cubuk(ad("M2_BgAug"), R2, acc("M2_BgAug", "PlantDoc_All"), sd("M2_BgAug", "PlantDoc_All"))}
      <p class="grup-bas">Isı haritasının yaprağa düşen payı</p>${cubuk(ad("M1_Baseline"), R1, odak("M1_Baseline"), odakSd("M1_Baseline"))}${cubuk(ad("M2_BgAug"), R2, odak("M2_BgAug"), odakSd("M2_BgAug"))}
    </div>
    <p class="acik">${ref.merkez != null ? `Sadece fotoğrafın ortasına bakan bir model bile %${sayi(ref.merkez, 1)} alırdı: normal model bunu geçemiyor, bizim çözüm geçiyor. ` : ""}Isı haritasının gösterdiği yerler silindiğinde normal modelin tahmini rastgele silmeden daha hızlı düşmüyor (${sayi(sil("M1_Baseline"), 3)}), bizim çözümde düşüyor (+${sayi(sil("M2_BgAug"), 3)}). Yani normal modelin ısı haritası yaprağın üstünde görünse bile kararını açıklamıyor.</p>
    <p class="kaynak">Kaynak: eval_3seed_summary.csv, master_results_3seed_mean_std.csv</p></article>`);
  $("#bulgular").innerHTML = b.join("");
  const enIyi = Math.max(...["M1_Baseline", "M2_BgAug", "M3_CBAM", "M4_CBAM_BgAug"].map(k => acc(k, "PlantDoc_All")));
  $("#durust").innerHTML = `<span class="rozet" style="background:var(--m1)">!</span><div><b>Dürüst not: sorun azaldı ama tamamen bitmedi.</b>
    <p>Tarlada en iyi sonuç %${sayi(enIyi, 1)}. 8 hastalık arasında rastgele tahmin %12,5 olurdu, yani gerçek bir ilerleme var. Ama modeller hiç tarla fotoğrafı görmeden eğitildi; tarlada birden fazla yaprak, el, gölge ve bulanıklık var. Projenin amacı tarlada yüksek doğruluk değil, kopyayı ölçmek ve neyin engellediğini göstermekti.</p></div>`;
}

const KOSUL = { PV_Orig: "Laboratuvar", PV_LeafOnly: "Sadece yaprak", PV_BgMasked: "Yaprak kapalı", PV_BgNoShape: "Sadece zemin", PlantDoc_All: "Tarla (744)", PlantDoc_Test: "Tarla test (69)" };
const DUSUK_IYI = new Set(["PV_BgMasked", "PV_BgNoShape"]);
const METRIK = { Acc: "Doğruluk", F1: "F1", ROC: "ROC-AUC", PR: "PR-AUC" };
function tabloCiz() {
  const R = S.sonuclar, k = S.metrik, yuzdeMi = k === "Acc" || k === "F1";
  const seg = $("#metrik"); seg.innerHTML = "";
  Object.entries(METRIK).forEach(([id, ad]) => {
    const b = el("button", "", ad); b.setAttribute("aria-pressed", id === k);
    b.onclick = () => { S.metrik = id; tabloCiz(); };
    seg.append(b);
  });
  const kosullar = [...new Set(R.kosullar.map(r => r.Condition))];
  const satir = (m, c) => R.kosullar.find(x => x.Key === m && x.Condition === c) || {};
  const deger = (m, c) => parseFloat(satir(m, c)[k + "_mean"]);
  let h = `<thead><tr><th>Model</th>${kosullar.map(c => `<th>${KOSUL[c] || c}</th>`).join("")}</tr></thead><tbody>`;
  S.d.modeller.forEach(m => {
    h += `<tr><td><span class="nokta" style="background:${RENK[m.key]}"></span> ${m.ad} <small>${m.kisa}</small></td>`;
    kosullar.forEach(c => {
      const hepsi = S.d.modeller.map(x => deger(x.key, c)), v = deger(m.key, c);
      const en = DUSUK_IYI.has(c) && k === "Acc" ? Math.min(...hepsi) : Math.max(...hepsi);
      const s = parseFloat(satir(m.key, c)[k + "_std"]);
      h += `<td class="${v === en ? "en" : ""}">${v === en ? "● " : ""}${sayi(v, yuzdeMi ? 1 : 3)}<small>±${sayi(s, yuzdeMi ? 1 : 3)}</small></td>`;
    });
    h += "</tr>";
  });
  $("#tablo").innerHTML = h + "</tbody>";
}

function egriCiz() {
  const G = S.sonuclar.gecmis, svg = $("#egri"), W = 560, H = 230, p = { l: 36, r: 10, t: 10, b: 24 };
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const seriler = Object.entries(G).filter(([, g]) => g && g.val_f1);
  if (!seriler.length) { svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="currentColor" opacity=".6" font-size="13">Eğitim geçmişi dosyası bulunamadı</text>`; return; }
  $("#egriBaslik").textContent = `Eğitim boyunca doğrulama başarısı (F1, ${S.d.seed} numaralı tekrar)`;
  const n = Math.max(...seriler.map(([, g]) => g.val_f1.length));
  const tum = seriler.flatMap(([, g]) => g.val_f1), lo = Math.floor(Math.min(...tum) * 20) / 20, hi = 1;
  const x = i => p.l + i / Math.max(1, n - 1) * (W - p.l - p.r), y = v => p.t + (hi - v) / (hi - lo) * (H - p.t - p.b);
  let s = "";
  for (let v = lo; v <= hi + 1e-9; v += .05) s += `<line x1="${p.l}" x2="${W - p.r}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" opacity=".1"/><text x="${p.l - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="currentColor" opacity=".55">${Math.round(v * 100)}</text>`;
  for (let i = 0; i < n; i += Math.ceil(n / 8)) s += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="currentColor" opacity=".55">${i + 1}</text>`;
  seriler.forEach(([k, g]) => { s += `<polyline fill="none" stroke="${RENK[k]}" stroke-width="2.2" stroke-linejoin="round" points="${g.val_f1.map((v, i) => `${x(i)},${y(v)}`).join(" ")}"/>`; });
  svg.innerHTML = s;
  $("#egriLejant").innerHTML = seriler.map(([k, g]) => `<span><span class="nokta" style="background:${RENK[k]}"></span>${model(k).ad} · en iyi %${sayi(Math.max(...g.val_f1) * 100, 1)}</span>`).join("") + `<span>yatay: epoch</span>`;
}

function xaiCiz() {
  const oz = S.sonuclar.ozet, ref = S.sonuclar.referans || {};
  if (!oz) { $("#xai").innerHTML = `<p class="not">Özet dosyası yok.</p>`; return; }
  const satir = k => oz.find(r => r.Model.startsWith(model(k).kisa)) || {};
  const adHucre = k => `<span><span class="nokta" style="background:${RENK[k]}"></span> ${model(k).ad}</span>`;
  const pm = (v, d) => { const t = String(v ?? "").split("+/-"); return sayi(t[0], d) + (t[1] ? `<small>±${sayi(t[1], d)}</small>` : ""); };
  let h = `<p class="xlbl">Isı haritasının yaprağa düşen payı</p><div class="xbloc">`;
  S.d.modeller.forEach(m => { const v = ilk(satir(m.key)["Leaf Focus (%)"]); h += `<div class="xr">${adHucre(m.key)}<span class="yol"><i style="left:0;width:${v}%;background:${RENK[m.key]}"></i></span><b>%${pm(satir(m.key)["Leaf Focus (%)"], 1)}</b></div>`; });
  const c = (v, e, alt) => v == null ? "" : `<i class="${alt ? "alt" : ""}" style="left:${v}%"><em>${e} %${sayi(v, 1)}</em></i>`;
  h += `<div class="refov">${c(ref.yaprak_alani, "yaprak alanı")}${c(ref.merkez, "ortaya bakan", true)}</div></div>`;
  h += `<p class="not">Kesik çizgiler hiçbir şey öğrenmemiş modellerin alacağı değerler: ısıyı her yere eşit yayan model yaprak alanı kadar, sadece ortaya bakan model %${sayi(ref.merkez, 1)} alır.</p>`;
  h += `<p class="xlbl">Silme kazancı: ısı haritası rastgeleden ne kadar iyi?</p>`;
  const vals = S.d.modeller.map(m => ilk(satir(m.key)["Del Gain (Rand-CAM)"])), ust = Math.max(.2, ...vals.map(Math.abs));
  S.d.modeller.forEach((m, i) => {
    const v = vals[i], w = Math.abs(v) / ust * 50;
    h += `<div class="xr">${adHucre(m.key)}<span class="yol sifir"><i style="left:${v >= 0 ? 50 : 50 - w}%;width:${w}%;background:${RENK[m.key]}"></i></span><b>${pm(satir(m.key)["Del Gain (Rand-CAM)"], 3)}</b></div>`;
  });
  h += `<p class="not">Isı haritasının "önemli" dediği pikseller silinince tahmin rastgele silmeye göre daha hızlı düşüyorsa pozitif çıkar. Sıfır ya da negatif: harita modelin kararını açıklamıyor.</p><p class="kaynak">Kaynak: master_results_3seed_mean_std.csv, run_metadata.json, notebook çıktısı</p>`;
  $("#xai").innerHTML = h;
}

/* =============================================================== hakkinda */
const SOZLUK = [
  ["Kısayol öğrenme", "Modelin asıl işi (hastalığı görmek) yerine işine yarayan kolay bir ipucunu (arka plan, ışık) ezberlemesi. Kopya çekmek gibi."],
  ["CNN / ResNet18", "Fotoğraflardan öğrenen yapay sinir ağı türü. Dört modelin hepsi aynı ResNet18 ağını kullanıyor."],
  ["Isı haritası (Grad-CAM)", "Modelin kararını verirken fotoğrafın en çok hangi bölgesine baktığını gösteren harita."],
  ["Dikkat modülü (CBAM)", "Modele 'nereye bakacağını kendin öğren' diye eklenen küçük bir parça. Projede işe yaramadı."],
  ["Arka plan değişimi", "Eğitim sırasında yaprakları kesip rastgele zeminlerin (toprak, çim, kumaş…) üstüne koymak. Böylece zemin bir ipucu olmaktan çıkar."],
  ["Tekrar (seed)", "Aynı model farklı rastgele başlangıçlarla 3 kez eğitildi. Sonuç 3'ünde de aynıysa şans eseri değildir."],
  ["Doğruluk", "Test fotoğraflarının yüzde kaçını doğru bildiği."],
  ["F1, ROC-AUC, PR-AUC", "Doğruluğa benzer, sınıflar arasındaki dengesizliği de hesaba katan ölçütler. 1'e (ya da %100'e) yakın olması iyi."],
  ["PlantVillage", "Laboratuvarda, düz zeminde çekilmiş yaprak fotoğrafları. Eğitim burada yapıldı."],
  ["PlantDoc", "İnternetten toplanmış gerçek tarla fotoğrafları. Modeller bunları hiç görmedi."],
];
function hakkindaCiz() {
  if (!S.d) return;
  $("#sozluk").innerHTML = SOZLUK.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("");
  $("#modelListe").innerHTML = S.d.modeller.map(m => `<div class="ml"><span class="nokta" style="background:${RENK[m.key]}"></span><div><b>${m.ad}</b> <small style="display:inline">${m.kisa} · ${m.rol}</small><small>${m.aciklama}</small></div></div>`).join("");
  const ref = S.sonuclar && S.sonuclar.referans || {};
  const yuklu = S.d.modeller.map(m => `${m.kisa}: ${m.seedler.length} tekrar`).join(", ");
  $("#kaynaklar").innerHTML = `
    <div class="kaynak-satir"><b>"Dene" ekranı: canlı</b><span>Her tahmin, ısı haritası ve oran o anda modellerden hesaplanır. Yüklü modeller: ${yuklu}. Isı haritaları ${S.d.seed} numaralı tekrardan.</span></div>
    <div class="kaynak-satir"><b>Açılış örneği: koddan seçilir</b><span>Uygulama açılırken test fotoğraflarını farklı zeminlerde dener, farkın en net olduğunu gösterir.</span></div>
    <div class="kaynak-satir"><b>"Ne bulduk?" ekranı: proje dosyaları</b><span><code>eval_3seed_summary.csv</code>, <code>master_results_3seed_mean_std.csv</code>, <code>run_metadata.json</code>${ref.egitim_dk ? ` · eğitim: ${ref.epoch} epoch, ${ref.gpu}, toplam ${sayi(ref.egitim_dk)} dk` : ""}</span></div>
    <div class="kaynak-satir"><b>Çalıştığı yer</b><span>${S.d.cihaz} · model klasörü <code>${S.d.klasor || "bulunamadı"}</code></span></div>`;
}

basla();
