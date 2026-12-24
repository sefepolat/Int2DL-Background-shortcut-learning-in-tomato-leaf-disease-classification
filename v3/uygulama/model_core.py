"""
Modelin cekirdegi: notebook'taki model, Grad-CAM ve test fonksiyonlarinin aynisi.
v3 notebook'undaki LeafResNet18V3 / ResidualCBAMV3 ile katmanlari ve hesaplamasi birebir aynidir;
tek fark egitim baslangic degerleridir (gate=0.0, sifir baslatilmis conv), egitilmis agirlik yuklenince fark kalmaz.
Uygulama tarafinda eklenenler en altta: yuklenen fotograflar icin otomatik yaprak maskesi.
"""

import random

import cv2
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from torchvision import models, transforms

IMG_SIZE = 224
SEED = 42
IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]
NEUTRAL_GRAY_RGB = (124, 116, 104)

CLASS_NAMES = ["Bacterial_spot", "Early_blight", "Late_blight", "Leaf_Mold", "Septoria_leaf_spot",
               "Yellow_Leaf_Curl_Virus", "Mosaic_virus", "Healthy"]
SINIF_TR = ["Bakteriyel leke", "Erken yanıklık", "Geç yanıklık", "Yaprak küfü", "Septorya yaprak lekesi",
            "Sarı yaprak kıvırcıklığı virüsü", "Mozaik virüsü", "Sağlıklı"]
NUM_CLASSES = len(CLASS_NAMES)

DENEYLER = [
    {"key": "M1_Baseline", "kisa": "M1", "ad": "Düz model", "cbam": False, "bg": False},
    {"key": "M2_BgAug", "kisa": "M2", "ad": "Arka plan değişimi", "cbam": False, "bg": True},
    {"key": "M3_CBAM", "kisa": "M3", "ad": "CBAM", "cbam": True, "bg": False},
    {"key": "M4_CBAM_BgAug", "kisa": "M4", "ad": "CBAM + arka plan", "cbam": True, "bg": True},
]

eval_tf = transforms.Compose([
    transforms.Resize((IMG_SIZE, IMG_SIZE)),
    transforms.ToTensor(),
    transforms.Normalize(IMAGENET_MEAN, IMAGENET_STD),
])


# ---------------------------------------------------------------- model (notebook hucre 8)
class ChannelAttention(nn.Module):
    def __init__(self, channels: int, reduction: int = 16):
        super().__init__()
        mid = max(channels // reduction, 8)
        self.mlp = nn.Sequential(
            nn.Conv2d(channels, mid, kernel_size=1, bias=False),
            nn.ReLU(inplace=True),
            nn.Conv2d(mid, channels, kernel_size=1, bias=False),
        )

    def forward(self, x):
        avg_out = self.mlp(F.adaptive_avg_pool2d(x, 1))
        max_out = self.mlp(F.adaptive_max_pool2d(x, 1))
        return torch.sigmoid(avg_out + max_out)


class SpatialAttentionV2(nn.Module):
    def __init__(self, kernel_size: int = 3):
        super().__init__()
        self.conv = nn.Conv2d(2, 1, kernel_size=kernel_size, padding=kernel_size // 2,
                              padding_mode="reflect", bias=True)
        self.last_map = None

    def forward(self, x):
        avg_map = x.mean(dim=1, keepdim=True)
        max_map, _ = x.max(dim=1, keepdim=True)
        attn = torch.sigmoid(self.conv(torch.cat([avg_map, max_map], dim=1)))
        self.last_map = attn.detach()
        return attn


class ResidualCBAM(nn.Module):
    def __init__(self, channels: int, reduction: int = 16, kernel_size: int = 3):
        super().__init__()
        self.ca = ChannelAttention(channels, reduction)
        self.sa = SpatialAttentionV2(kernel_size)
        self.gate = nn.Parameter(torch.tensor(-1.0))

    def forward(self, x):
        refined = x * self.ca(x)
        refined = refined * self.sa(refined)
        alpha = torch.sigmoid(self.gate)
        return (1.0 - alpha) * x + alpha * refined


class LeafResNet18V2(nn.Module):
    def __init__(self, num_classes: int = NUM_CLASSES, use_cbam: bool = False):
        super().__init__()
        self.use_cbam = use_cbam
        base = models.resnet18(weights=None)  # agirliklar checkpoint'ten gelir
        self.stem = nn.Sequential(base.conv1, base.bn1, base.relu, base.maxpool)
        self.layer1, self.layer2, self.layer3, self.layer4 = base.layer1, base.layer2, base.layer3, base.layer4
        self.cbam4 = ResidualCBAM(512, reduction=16, kernel_size=3) if use_cbam else nn.Identity()
        self.pool = nn.AdaptiveAvgPool2d(1)
        self.head = nn.Sequential(nn.Dropout(p=0.3), nn.Linear(512, num_classes))

    def forward_with_features(self, x):
        x = self.stem(x)
        x = self.layer1(x)
        x = self.layer2(x)
        x = self.layer3(x)
        feat = self.cbam4(self.layer4(x))
        logits = self.head(self.pool(feat).flatten(1))
        return logits, feat

    def forward(self, x):
        return self.forward_with_features(x)[0]

    def get_spatial_attention_map(self):
        if not self.use_cbam or self.cbam4.sa.last_map is None:
            return None
        return self.cbam4.sa.last_map

    def get_cbam_alpha(self):
        return float(torch.sigmoid(self.cbam4.gate).item()) if self.use_cbam else None


# ---------------------------------------------------------------- Grad-CAM (notebook hucre 14)
class BatchedGradCAM:
    def __init__(self, model: LeafResNet18V2):
        self.model = model

    def __call__(self, x: torch.Tensor, class_idx=None):
        self.model.eval()
        self.model.zero_grad(set_to_none=True)
        with torch.enable_grad():
            logits, feat = self.model.forward_with_features(x)
            feat.retain_grad()
            if class_idx is None:
                class_idx = logits.argmax(dim=1)
            scores = logits.gather(1, class_idx.view(-1, 1)).sum()
            scores.backward()
            weights = feat.grad.mean(dim=(2, 3), keepdim=True)
            cam = F.relu((weights * feat).sum(dim=1, keepdim=True))
            cam = F.interpolate(cam, size=(IMG_SIZE, IMG_SIZE), mode="bilinear", align_corners=False)
            cam = cam.squeeze(1).detach().cpu().numpy()
        out = []
        for c in cam:
            lo, hi = c.min(), c.max()
            out.append((c - lo) / (hi - lo) if hi - lo > 1e-8 else np.zeros_like(c))
        return np.stack(out, 0), F.softmax(logits.detach(), dim=1).cpu().numpy()


def overlay_heatmap(img_rgb: np.ndarray, cam: np.ndarray, alpha: float = 0.45) -> np.ndarray:
    heat = cv2.applyColorMap(np.uint8(255 * np.clip(cam, 0, 1)), cv2.COLORMAP_JET)
    heat = cv2.cvtColor(heat, cv2.COLOR_BGR2RGB)
    return np.clip((1 - alpha) * img_rgb.astype(np.float32) + alpha * heat.astype(np.float32), 0, 255).astype(np.uint8)


def heat_rgb(cam: np.ndarray) -> np.ndarray:
    heat = cv2.applyColorMap(np.uint8(255 * np.clip(cam, 0, 1)), cv2.COLORMAP_JET)
    return cv2.cvtColor(heat, cv2.COLOR_BGR2RGB)


# ---------------------------------------------------------------- test kosullari (notebook hucre 5)
def extract_leaf_mask(seg_rgb: np.ndarray, thresh: int = 15) -> np.ndarray:
    mask = (seg_rgb.max(axis=-1) > thresh).astype(np.uint8)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)
    if mask.sum() < 50:
        h, w = mask.shape
        mask[h // 4: 3 * h // 4, w // 4: 3 * w // 4] = 1
    return mask


def composite_natural_bg_v2(img_rgb, mask, bg_rgb, multiscale=True, bokeh_prob=0.35):
    h, w = img_rgb.shape[:2]
    bh, bw = bg_rgb.shape[:2]
    if bh >= h and bw >= w:
        top, left = random.randint(0, bh - h), random.randint(0, bw - w)
        bg_crop = bg_rgb[top: top + h, left: left + w].copy()
    else:
        bg_crop = cv2.resize(bg_rgb, (w, h), interpolation=cv2.INTER_LINEAR)
    if random.random() < bokeh_prob:
        k = random.choice([3, 5, 7])
        bg_crop = cv2.GaussianBlur(bg_crop, (k, k), 0)
    bg_crop = np.clip(bg_crop.astype(np.float32) * random.uniform(0.70, 1.20), 0, 255).astype(np.uint8)
    leaf_canvas, mask_canvas = img_rgb, mask
    if multiscale and random.random() < 0.50:
        scale = random.uniform(0.60, 0.92)
        nh, nw = max(32, int(h * scale)), max(32, int(w * scale))
        leaf_small = cv2.resize(img_rgb, (nw, nh), interpolation=cv2.INTER_LINEAR)
        mask_small = cv2.resize(mask, (nw, nh), interpolation=cv2.INTER_NEAREST)
        y0, x0 = random.randint(0, h - nh), random.randint(0, w - nw)
        leaf_canvas, mask_canvas = np.zeros_like(img_rgb), np.zeros_like(mask)
        leaf_canvas[y0: y0 + nh, x0: x0 + nw] = leaf_small
        mask_canvas[y0: y0 + nh, x0: x0 + nw] = mask_small
    alpha = cv2.GaussianBlur(mask_canvas.astype(np.float32), (3, 3), 0)[..., None]
    blended = leaf_canvas.astype(np.float32) * alpha + bg_crop.astype(np.float32) * (1.0 - alpha)
    return np.clip(blended, 0, 255).astype(np.uint8)


def make_leaf_only(img_rgb, mask):
    out = np.full_like(img_rgb, NEUTRAL_GRAY_RGB, dtype=np.uint8)
    out[mask == 1] = img_rgb[mask == 1]
    return out


def make_bg_masked(img_rgb, mask):
    out = img_rgb.copy()
    out[mask == 1] = NEUTRAL_GRAY_RGB
    return out


def make_bg_no_silhouette(img_rgb, mask, seed=0):
    h, w = img_rgb.shape[:2]
    local_rng = np.random.default_rng(seed)
    bg_mask = mask == 0
    patch_size = 16
    pure = []
    for y in range(0, h - patch_size + 1, patch_size // 2):
        for x in range(0, w - patch_size + 1, patch_size // 2):
            if bg_mask[y: y + patch_size, x: x + patch_size].all():
                pure.append(img_rgb[y: y + patch_size, x: x + patch_size])
    out = np.zeros_like(img_rgb)
    if len(pure) >= 4:
        for y in range(0, h, patch_size):
            for x in range(0, w, patch_size):
                p = pure[int(local_rng.integers(0, len(pure)))]
                ph, pw = min(patch_size, h - y), min(patch_size, w - x)
                out[y: y + ph, x: x + pw] = p[:ph, :pw]
        return cv2.GaussianBlur(out, (3, 3), 0)
    bg_pixels = img_rgb[bg_mask]
    if len(bg_pixels) < 100:
        border = np.ones((h, w), dtype=bool)
        border[12:-12, 12:-12] = False
        bg_pixels = img_rgb[border]
    idx = local_rng.integers(0, len(bg_pixels), size=h * w)
    return cv2.GaussianBlur(bg_pixels[idx].reshape(h, w, 3), (3, 3), 0)


# ---------------------------------------------------------------- uygulamaya ozel
def otomatik_yaprak_maskesi(img_rgb: np.ndarray) -> np.ndarray:
    """Yuklenen fotografta yapragi ayirir (OpenCV GrabCut).
    Varsayim: yaprak kadrajin ortasinda. Duz arka planda iyi, kalabalik tarla fotograflarinda yaklasiktir."""
    h, w = img_rgb.shape[:2]
    hsv = cv2.cvtColor(img_rgb, cv2.COLOR_RGB2HSV)
    hue, sat, val = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    aday = ((hue >= 10) & (hue <= 95) & (sat > 50) & (val > 40)).astype(np.uint8)
    # kenar seridi her zaman arka plan, merkez her zaman muhtemel yaprak
    gc = np.full((h, w), cv2.GC_PR_BGD, np.uint8)
    my, mx = int(h * 0.12), int(w * 0.12)
    ic = np.zeros((h, w), bool); ic[my:h - my, mx:w - mx] = True
    gc[ic & (aday == 1)] = cv2.GC_PR_FGD
    cy, cx = h // 2, w // 2
    merkez = np.zeros((h, w), bool); merkez[cy - h // 10: cy + h // 10, cx - w // 10: cx + w // 10] = True
    gc[merkez & (aday == 1)] = cv2.GC_FGD
    gc[:4], gc[-4:], gc[:, :4], gc[:, -4:] = cv2.GC_BGD, cv2.GC_BGD, cv2.GC_BGD, cv2.GC_BGD
    try:
        bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
        cv2.grabCut(cv2.cvtColor(img_rgb, cv2.COLOR_RGB2BGR), gc, None, bgd, fgd, 4, cv2.GC_INIT_WITH_MASK)
        mask = np.isin(gc, [cv2.GC_FGD, cv2.GC_PR_FGD]).astype(np.uint8)
    except cv2.error:
        mask = (aday & ic).astype(np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    # merkeze en yakin buyuk parca
    n, lab, stats, cent = cv2.connectedComponentsWithStats(mask, 8)
    if n > 1:
        puan = [stats[i, cv2.CC_STAT_AREA] / (1 + np.hypot(cent[i][0] - cx, cent[i][1] - cy) / (0.25 * w)) for i in range(1, n)]
        mask = (lab == 1 + int(np.argmax(puan))).astype(np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
    if mask.sum() < 0.03 * h * w:
        mask = np.zeros((h, w), np.uint8)
        mask[h // 6: 5 * h // 6, w // 6: 5 * w // 6] = 1
    return mask
