# Yaprak Lab (sunum arayüzü)

Projeyi bilmeyen birine 3 adımda anlatan yerel uygulama. İnternet gerekmez.

1. **Sorun:** Uygulama açılırken test fotoğraflarını farklı zeminlerde dener ve normal modelin en çok şaşırdığı örneği kendisi seçip gösterir.
2. **Dene:** Bir yaprak seç, bir şeyi değiştir (zemin, sadece yaprak, yaprağı sil, kötü çekim), modellerin "önce → sonra" cevabına bak. Varsayılan olarak Normal model (M1) ile Bizim çözüm (M2) yan yana; dikkat modüllü M3 ve M4 isteğe bağlı açılır. Her kartta 3 tekrarın kaçının aynı cevabı verdiği yazar.
3. **Ne bulduk?:** 4 bulgu, sayılar `v3/` klasöründeki 3 seed'li tablolardan okunur. En altta tam teknik tablo.

## Çalıştırma

```
pip install fastapi uvicorn
cd v3/yaprak_lab
python app.py
```

Tarayıcı kendiliğinden açılır (`http://127.0.0.1:8000`). Kapatmak için terminalde Ctrl+C.
Sağ üstte koyu/açık tema ve **Sunum modu** (yazılar büyür, ← → tuşlarıyla bölümler arasında geçilir) var.

## Model dosyaları

12 model (4 tür × 3 seed): `M1_Baseline_seed42_best.pt`, `..._seed123_best.pt`, `..._seed2024_best.pt` ve M2, M3, M4 için aynısı.
Sırayla şu klasörlerde aranır: `v3/yaprak_lab/modeller/`, `v3/checkpoints/`, repo kökünde `checkpoints/`, `Masaüstü/checkpoints/`.
Isı haritaları seed 42'den gelir (`--seed 123` ile değiştirilebilir). Sadece seed 42 dosyaları varsa da çalışır; o zaman "3 tekrar" satırı görünmez.

## Dosyalar

- `app.py`: sunucu. Uç noktalar: `/api/durum`, `/api/vitrin`, `/api/analiz`, `/api/sonuclar`
- `model_core.py`: model mimarisi, Grad-CAM ve testler (notebook ile aynı hesaplama)
- `static/`: arayüz
- `ornekler/`: 24 laboratuvar (PlantVillage test ayrımı, eğitimde görülmedi) + 24 tarla (PlantDoc) fotoğrafı
- `dokular/`: zemin dokuları
