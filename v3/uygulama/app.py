"""
Yaprak Lab - sunum arayuzu (v3, 3 seed).

Calistirma (bu klasorde):
    python app.py
Tarayicida http://127.0.0.1:8000 acilir. Kapatmak icin Ctrl+C.

Modeller: {key}_seed{42,123,2024}_best.pt dosyalari su klasorlerde aranir (ilk bulunan):
    yaprak_lab/modeller/ -> v3/checkpoints/ -> repo/checkpoints/ -> Masaustu/checkpoints/
Grad-CAM ve isi haritalari --seed ile secilen modelden (varsayilan 42) gelir; diger seed'ler
"3 tekrarin kacinda ayni cevap" bilgisi icin kullanilir.
Sonuc tablolari v3/ klasorundeki CSV dosyalarindan okunur.
"""

import argparse
import base64
import csv
import json
import random
import re
import sys
import threading
import webbrowser
from pathlib import Path

import cv2
import numpy as np
import torch
import torch.nn.functional as F
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image
from pydantic import BaseModel

import model_core as mc

try:
    sys.stdout.reconfigure(errors="replace")
except AttributeError:
    pass

KOK = Path(__file__).resolve().parent


def varsayilan_sonuc_klasoru():
    adaylar = [KOK.parent, KOK.parent / "v3", KOK.parent.parent / "v3"]
    for aday in adaylar:
        if (aday / "eval_3seed_summary.csv").exists():
            return str(aday)
    return str(KOK.parent)


ap = argparse.ArgumentParser()
ap.add_argument("--modeller", default=None, help="checkpoint (.pt) klasoru")
ap.add_argument("--sonuclar", default=varsayilan_sonuc_klasoru(), help="sonuc CSV klasoru (v3)")
ap.add_argument("--seed", type=int, default=42, help="isi haritalari icin ana seed")
ap.add_argument("--port", type=int, default=8000)
ap.add_argument("--tarayici-acma", action="store_true")
ARGS, _ = ap.parse_known_args()

CIHAZ = torch.device("cuda" if torch.cuda.is_available() else "cpu")
SEEDLER = [42, 123, 2024]

# Arayuzde kullanilan isimler (teknik kod yaninda kucuk yazilir)
MODEL_BILGI = {
    "M1_Baseline": {"kisa": "M1", "ad": "Normal model", "rol": "Sorunu gösteren model",
                    "aciklama": "Laboratuvar fotoğraflarıyla, olduğu gibi eğitildi."},
    "M2_BgAug": {"kisa": "M2", "ad": "Bizim çözüm", "rol": "Final model",
                 "aciklama": "Eğitimde yaprakların arka planı rastgele zeminlerle değiştirildi."},
    "M3_CBAM": {"kisa": "M3", "ad": "Dikkat modüllü", "rol": "Deneme",
                "aciklama": "Normal modele dikkat modülü (CBAM) eklendi."},
    "M4_CBAM_BgAug": {"kisa": "M4", "ad": "Dikkat + zemin", "rol": "Deneme",
                      "aciklama": "Dikkat modülü ve arka plan değişimi birlikte."},
}

UYARILAR = []


# ---------------------------------------------------------------- modeller
def model_klasoru():
    if ARGS.modeller:
        return Path(ARGS.modeller)
    adaylar = [KOK / "modeller", KOK.parent / "checkpoints", KOK.parent.parent / "checkpoints",
               Path.home() / "Desktop" / "checkpoints", Path.home() / "Masaüstü" / "checkpoints",
               Path.home() / "OneDrive" / "Desktop" / "checkpoints"]
    for d in adaylar:
        if d.exists() and all((d / f"{e['key']}_seed{ARGS.seed}_best.pt").exists() for e in mc.DENEYLER):
            return d
    return None


KLASOR = model_klasoru()
MODELLER = {}          # MODELLER[key][seed] = model
ALPHA = {}             # ana seed icin CBAM kapisi
GECMIS = {}
for e in mc.DENEYLER:
    MODELLER[e["key"]] = {}
    for s in SEEDLER:
        yol = KLASOR / f"{e['key']}_seed{s}_best.pt" if KLASOR else None
        if not yol or not yol.exists():
            continue
        sd = torch.load(yol, map_location="cpu", weights_only=True)
        if any(k.startswith("cbam3.") for k in sd):
            UYARILAR.append(f"{yol.name} eski (v1) sürüme ait, yüklenmedi.")
            continue
        m = mc.LeafResNet18V2(use_cbam=e["cbam"])
        try:
            m.load_state_dict(sd)
        except RuntimeError:
            UYARILAR.append(f"{yol.name} bu uygulamanın model yapısına uymuyor, yüklenmedi.")
            continue
        MODELLER[e["key"]][s] = m.to(CIHAZ).eval()
    ana = MODELLER[e["key"]].get(ARGS.seed)
    ALPHA[e["key"]] = ana.get_cbam_alpha() if ana is not None else None
    h = KLASOR / f"{e['key']}_seed{ARGS.seed}_history.json" if KLASOR else None
    GECMIS[e["key"]] = json.loads(h.read_text(encoding="utf-8")) if h and h.exists() else None

if not KLASOR:
    UYARILAR.append(f"v3 model dosyaları bulunamadı (ör. M1_Baseline_seed{ARGS.seed}_best.pt). "
                    "Masaüstündeki checkpoints klasörüne koyun ya da --modeller ile klasör verin.")
HAZIR = all(ARGS.seed in MODELLER[e["key"]] for e in mc.DENEYLER)

print(f"Cihaz: {CIHAZ} | model klasoru: {KLASOR or 'bulunamadi'} | sonuclar: {ARGS.sonuclar}")
for e in mc.DENEYLER:
    print(f"  {e['kisa']} {MODEL_BILGI[e['key']]['ad']:<16} seed: {sorted(MODELLER[e['key']])}")
for u in UYARILAR:
    print("  UYARI:", u)

# ---------------------------------------------------------------- ornekler ve dokular
ORNEKLER = json.loads((KOK / "ornekler" / "ornekler.json").read_text(encoding="utf-8"))
ORNEK = {o["id"]: o for o in ORNEKLER}
DOKU_AD = {"toprak": "Toprak", "cim": "Çim", "tahta": "Tahta", "cakil": "Çakıl", "kumas": "Kumaş", "koyu": "Koyu zemin",
           "kuru_toprak": "Kuru toprak", "yosun": "Yosun", "beton": "Beton", "saman": "Saman",
           "yaprak_golge": "Yaprak gölgesi", "kum": "Kum"}
DOKU_SIRA = ["toprak", "cim", "tahta", "cakil", "kumas", "koyu"]   # arayuzde gosterilen 6 zemin
DOKULAR = [KOK / "dokular" / f"{d}.jpg" for d in DOKU_SIRA if (KOK / "dokular" / f"{d}.jpg").exists()]
DOKU_ON = {}


def oku_rgb(yol):
    return np.array(Image.open(yol).convert("RGB"))


def doku(i):
    if i not in DOKU_ON:
        DOKU_ON[i] = oku_rgb(DOKULAR[i % len(DOKULAR)])
    return DOKU_ON[i]


def kare(img, kirp=True):
    # Veri seti ornekleri notebook'taki gibi dogrudan 224x224'e kucultulur; yuklenen fotograflar once ortadan kirpilir.
    if not kirp:
        return np.array(Image.fromarray(img).resize((mc.IMG_SIZE, mc.IMG_SIZE), Image.BILINEAR))
    h, w = img.shape[:2]
    k = min(h, w)
    img = img[(h - k) // 2:(h - k) // 2 + k, (w - k) // 2:(w - k) // 2 + k]
    return cv2.resize(img, (mc.IMG_SIZE, mc.IMG_SIZE), interpolation=cv2.INTER_AREA)


def jpg64(img_rgb, q=90):
    _, b = cv2.imencode(".jpg", cv2.cvtColor(img_rgb, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, q])
    return "data:image/jpeg;base64," + base64.b64encode(b.tobytes()).decode()


def png64(rgba):
    _, b = cv2.imencode(".png", cv2.cvtColor(rgba, cv2.COLOR_RGBA2BGRA))
    return "data:image/png;base64," + base64.b64encode(b.tobytes()).decode()


def isi_katmani(cam):
    """Tek renkli, saydam isi katmani: modelin baktigi yer sicak renkle parlar, gerisi saydam kalir."""
    c = cv2.resize(cam.astype(np.float32), (mc.IMG_SIZE * 2, mc.IMG_SIZE * 2), interpolation=cv2.INTER_CUBIC)
    c = np.clip((c - c.min()) / (c.max() - c.min() + 1e-8), 0, 1)
    sari, kirmizi = np.array([255, 214, 10], np.float32), np.array([255, 64, 0], np.float32)
    renk = sari * (1 - c[..., None]) + kirmizi * c[..., None]
    alfa = np.clip((c - 0.25) / 0.75, 0, 1) ** 1.2 * 225
    return png64(np.dstack([renk, alfa]).astype(np.uint8))


def coz64(veri):
    if "," in veri:
        veri = veri.split(",", 1)[1]
    bgr = cv2.imdecode(np.frombuffer(base64.b64decode(veri), np.uint8), cv2.IMREAD_COLOR)
    if bgr is None:
        raise HTTPException(400, "Görüntü okunamadı")
    return cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)


def ornek_yukle(o):
    img = kare(oku_rgb(KOK / "ornekler" / o["dosya"]), kirp=False)
    if o["maske"]:
        m = oku_rgb(KOK / "ornekler" / o["maske"])[..., 0]
        mask = (cv2.resize(m, (mc.IMG_SIZE, mc.IMG_SIZE), interpolation=cv2.INTER_NEAREST) > 127).astype(np.uint8)
        return img, mask, "veri seti"
    return img, mc.otomatik_yaprak_maskesi(img), "otomatik"


# ---------------------------------------------------------------- testler
TESTLER = {
    "yok": "Hiçbir şey değiştirme",
    "zemin": "Zemini değiştir",
    "sadece_yaprak": "Sadece yaprak kalsın",
    "yaprak_sil": "Yaprağı sil",
    "karanlik": "Karanlık çekim",
    "bulanik": "Bulanık çekim",
}
YAPRAKSIZ = {"yaprak_sil"}


def testi_uygula(img, mask, test, d):
    random.seed(mc.SEED + d)
    if test == "zemin":
        return mc.composite_natural_bg_v2(img, mask, doku(d), multiscale=False, bokeh_prob=0.3)
    if test == "sadece_yaprak":
        return mc.make_leaf_only(img, mask)
    if test == "yaprak_sil":
        return mc.make_bg_no_silhouette(img, mask, seed=mc.SEED + d)
    if test == "karanlik":
        return np.clip(img.astype(np.float32) * 0.45, 0, 255).astype(np.uint8)
    if test == "bulanik":
        return cv2.GaussianBlur(img, (9, 9), 2.5)
    return img


def tensor(imgs):
    return torch.stack([mc.eval_tf(Image.fromarray(i)) for i in imgs]).to(CIHAZ)


@torch.no_grad()
def olasilik(model, x):
    return F.softmax(model(x), dim=1).cpu().numpy()


# ---------------------------------------------------------------- vitrin: acilis ekranindaki ornegi koddan sec
VITRIN = {"durum": "hesaplaniyor"}


def vitrin_hesapla():
    try:
        if not HAZIR:
            VITRIN.update(durum="yok")
            return
        m1, m2 = MODELLER["M1_Baseline"][ARGS.seed], MODELLER["M2_BgAug"][ARGS.seed]
        en_iyi = None
        for o in [o for o in ORNEKLER if o["kaynak"] == "lab"]:
            img, mask, _ = ornek_yukle(o)
            girdiler = [img] + [testi_uygula(img, mask, "zemin", d) for d in range(len(DOKULAR))]
            x = tensor(girdiler)
            p1, p2 = olasilik(m1, x), olasilik(m2, x)
            g = o["sinif"]
            if p1[0].argmax() != g or p2[0].argmax() != g:
                continue
            for d in range(len(DOKULAR)):
                t1, t2 = p1[d + 1], p2[d + 1]
                # Normal model sasirsin, bizim model dogru kalsin; puan = normal modelin dusus + bizim modelin guveni
                if t1.argmax() != g and t2.argmax() == g:
                    puan = (p1[0][g] - t1[g]) + t2[g] + t1.max()
                    if en_iyi is None or puan > en_iyi[0]:
                        en_iyi = (puan, o, d)
        if en_iyi is None:
            VITRIN.update(durum="yok")
            return
        VITRIN.update(durum="hazir", ornek=en_iyi[1]["id"], doku=en_iyi[2])
    except Exception as ex:  # vitrin olmasa da uygulama calismaya devam eder
        print("Vitrin hesaplanamadi:", ex)
        VITRIN.update(durum="yok")


# ---------------------------------------------------------------- sonuc tablolari
def csv_oku(ad):
    yol = Path(ARGS.sonuclar) / ad
    if not yol.exists():
        return None
    with open(yol, encoding="utf-8") as f:
        return list(csv.DictReader(f))


def referanslar():
    ref = {"yaprak_alani": None, "merkez": None, "seedler": None, "epoch": None, "egitim_dk": None, "gpu": None}
    klasor = Path(ARGS.sonuclar)
    meta = klasor / "run_metadata.json"
    if meta.exists():
        d = json.loads(meta.read_text(encoding="utf-8"))
        ref.update(yaprak_alani=d.get("mean_leaf_area_pct"), seedler=d.get("seeds"), epoch=d.get("epochs"),
                   egitim_dk=d.get("total_train_minutes"), gpu=d.get("gpu"))
    for nb in klasor.glob("*.ipynb"):
        metin = nb.read_text(encoding="utf-8", errors="ignore")
        m = re.search(r"Center Gaussian(?: baseline)?:\s*([0-9.]+)%", metin)
        if m:
            ref["merkez"] = float(m.group(1))
        break
    return ref


# ---------------------------------------------------------------- API
class Istek(BaseModel):
    ornek: str | None = None
    resim: str | None = None
    test: str = "yok"
    doku: int = 0


app = FastAPI(title="Yaprak Lab")


@app.get("/api/durum")
def durum():
    return {
        "cihaz": torch.cuda.get_device_name(0) if CIHAZ.type == "cuda" else "İşlemci (CPU)",
        "hazir": HAZIR,
        "seed": ARGS.seed,
        "klasor": str(KLASOR) if KLASOR else None,
        "sonuc_klasoru": ARGS.sonuclar,
        "uyarilar": UYARILAR,
        "modeller": [{"key": e["key"], **MODEL_BILGI[e["key"]], "cbam": e["cbam"], "bg": e["bg"],
                      "seedler": sorted(MODELLER[e["key"]]), "alpha": ALPHA[e["key"]],
                      "dosya": f"{e['key']}_seed{ARGS.seed}_best.pt"} for e in mc.DENEYLER],
        "siniflar": mc.SINIF_TR,
        "ornekler": ORNEKLER,
        "dokular": [{"i": i, "ad": DOKU_AD.get(p.stem, p.stem), "dosya": f"dokular/{p.name}"} for i, p in enumerate(DOKULAR)],
        "testler": TESTLER,
    }


@app.get("/api/vitrin")
def vitrin():
    return VITRIN


@app.get("/api/sonuclar")
def sonuclar():
    return {
        "klasor": ARGS.sonuclar,
        "kosullar": csv_oku("eval_3seed_summary.csv"),
        "seed_bazli": csv_oku("eval_per_seed.csv"),
        "ozet": csv_oku("master_results_3seed_mean_std.csv"),
        "veri": csv_oku("dataset_mapping_summary.csv"),
        "referans": referanslar(),
        "gecmis": GECMIS,
    }


@app.post("/api/analiz")
def analiz(ist: Istek):
    if not HAZIR:
        raise HTTPException(503, "Model dosyaları yüklenemedi. Proje hakkında sayfasındaki kurulum notuna bakın.")
    gercek = None
    if ist.ornek:
        o = ORNEK.get(ist.ornek)
        if not o:
            raise HTTPException(404, "Örnek bulunamadı")
        img, mask, maske_kaynak = ornek_yukle(o)
        gercek = o["sinif"]
    elif ist.resim:
        img = kare(coz64(ist.resim))
        mask, maske_kaynak = mc.otomatik_yaprak_maskesi(img), "otomatik"
    else:
        raise HTTPException(400, "Örnek ya da resim gerekli")

    test = ist.test if ist.test in TESTLER else "yok"
    sonra = testi_uygula(img, mask, test, ist.doku)
    x = tensor([img, sonra])

    cikti = []
    for e in mc.DENEYLER:
        k = e["key"]
        ana = MODELLER[k][ARGS.seed]
        cam, p = mc.BatchedGradCAM(ana)(x[1:2])
        p_sonra = p[0]
        p_once = olasilik(ana, x[0:1])[0]
        dikkat = None
        sa = ana.get_spatial_attention_map()
        if sa is not None:
            sa = F.interpolate(sa, size=(mc.IMG_SIZE, mc.IMG_SIZE), mode="bilinear", align_corners=False)[0, 0].cpu().numpy()
            dikkat = {"resim": isi_katmani(sa), "min": float(sa.min()), "max": float(sa.max())}
        # diger seed'ler: ayni degisiklik sonrasi ayni cevabi veriyorlar mi?
        seed_tahmin = {str(ARGS.seed): int(p_sonra.argmax())}
        for s, m in MODELLER[k].items():
            if s != ARGS.seed:
                seed_tahmin[str(s)] = int(olasilik(m, x[1:2])[0].argmax())
        sirali = np.argsort(-p_sonra)
        cikti.append({
            "key": k,
            "once": {"sinif": int(p_once.argmax()), "guven": float(p_once.max())},
            "sonra": {"sinif": int(p_sonra.argmax()), "guven": float(p_sonra.max())},
            "olasiliklar": [{"sinif": int(i), "p": float(p_sonra[i])} for i in sirali],
            "odak": None if test in YAPRAKSIZ else float((cam[0] * mask).sum() / (cam[0].sum() + 1e-8) * 100),
            "isi": isi_katmani(cam[0]),
            "dikkat": dikkat,
            "seedler": seed_tahmin,
        })
    return {
        "once": jpg64(img), "sonra": jpg64(sonra), "test": test, "gercek": gercek,
        "maske_kaynak": maske_kaynak, "yaprak_alani": float(mask.mean() * 100), "modeller": cikti,
    }


@app.get("/")
def ana_sayfa():
    return FileResponse(KOK / "static" / "index.html")


app.mount("/static", StaticFiles(directory=KOK / "static"), name="static")
app.mount("/ornekler", StaticFiles(directory=KOK / "ornekler"), name="ornekler")
app.mount("/dokular", StaticFiles(directory=KOK / "dokular"), name="dokular")

if __name__ == "__main__":
    import uvicorn
    threading.Thread(target=vitrin_hesapla, daemon=True).start()
    url = f"http://127.0.0.1:{ARGS.port}"
    print(f"\nYaprak Lab hazir: {url}  (kapatmak icin Ctrl+C)\n")
    if not ARGS.tarayici_acma:
        threading.Timer(1.5, lambda: webbrowser.open(url)).start()
    uvicorn.run(app, host="127.0.0.1", port=ARGS.port, log_level="warning")
