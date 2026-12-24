# Background Shortcut Learning in Tomato Leaf Disease Classification

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/sefepolat/Int2DL-leaf-disease-shortcut-learning-xai/blob/main/v3/Int2DL_leaf_disease_shortcut_learning_xai_v3.ipynb)

Course project for **Introduction to Deep Learning** by Süleyman Efe Polat (152120221169), Server Ahıskalı (152120231118), and Ata Özkan (152120221102).

CNNs trained on lab-collected PlantVillage images often reach 98–99% accuracy, but their performance drops sharply on field photographs because studio surfaces, lighting, and shadows correlate with class labels. We test whether spatial attention (CBAM), organic background replacement, or both reduce this reliance through a **3-seed 2x2 factorial ablation** (12 models total) on 8 tomato classes. Out-of-domain generalization is evaluated on 744 unseen PlantDoc field images alongside baseline-calibrated Grad-CAM metrics.

![2x2 Ablation Summary (3 Seeds)](v3/figures/fig3_2x2_summary.png)

## 3-Seed 2x2 Ablation Results (v3)

All four configurations use an ImageNet-pretrained ResNet18 backbone (frozen `conv1`–`layer2`, fine-tuned `layer3`–`layer4`, 16 epochs, AdamW `lr=3e-4`, weight decay `1e-4`), trained across 3 independent seeds (`42`, `123`, `2024`) on 1,960 balanced PlantVillage images (8 tomato classes × 350 total; fixed 70/15/15 split). For CBAM models (M3, M4), a single 3x3 reflect-padded residual CBAM block is placed after `layer4` with a zero-initialized spatial conv, initial blend weight `alpha = 0.50`, and a dedicated optimizer group (`10x` LR = `3e-3`, `weight_decay = 0.0`). All 744 matching PlantDoc images are held out exclusively for external evaluation.

| Model | CBAM | Bg-Aug | PV Orig Acc (%) | PV LeafOnly Acc (%) | PV BgMasked Acc (%) | PV BgNoShape ROC-AUC | PlantDoc Acc (%) | PlantDoc F1 (%) | PlantDoc ROC-AUC | Leaf Focus (%) | Del. Gain (Rand−CAM) |
|---|:---:|:---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| M1: Baseline | No | No | **98.97 ± 0.14** | 55.95 ± 8.34 | 31.90 ± 0.24 | 0.723 ± 0.017 | 28.32 ± 1.09 | 16.97 ± 1.14 | 0.674 ± 0.007 | 61.2 ± 1.0 | −0.007 ± 0.033 |
| **M2: Bg-Aug only** | No | Yes | 96.75 ± 0.69 | **94.37 ± 0.84** | 18.10 ± 2.58 | 0.633 ± 0.020 | **33.74 ± 0.70** | **23.79 ± 0.51** | **0.739 ± 0.005** | **74.2 ± 0.5** | **+0.144 ± 0.009** |
| M3: CBAM only | Yes | No | 98.57 ± 0.00 | 55.56 ± 2.65 | 36.27 ± 5.63 | 0.729 ± 0.023 | 27.33 ± 0.82 | 17.49 ± 0.19 | 0.664 ± 0.006 | 61.1 ± 0.5 | −0.044 ± 0.023 |
| M4: CBAM + Bg-Aug | Yes | Yes | 96.75 ± 0.55 | 94.05 ± 1.45 | **16.59 ± 4.63** | **0.631 ± 0.038** | 33.11 ± 0.76 | 22.87 ± 1.37 | 0.720 ± 0.010 | 73.8 ± 0.4 | +0.137 ± 0.024 |

*Notes on probes and baselines:*
- `PV BgNoShape` tiles background patches from the same image so no leaf pixels or silhouette remain (chance: 12.5% Acc / 0.50 ROC-AUC).
- `PV LeafOnly` replaces the background with neutral gray; because hard cutout edges are somewhat closer to the varied backgrounds seen by M2/M4 during training, we verify shortcut reliance independently using `PV BgNoShape`, `Leaf Focus` on unmodified images, and unseen `PlantDoc` photos.
- **Leaf Focus Ratio baselines (n = 420 test masks):** Mean leaf area (uniform heatmap) = **38.6%**, isotropic Center Gaussian prior = **61.8%**.
- **Deletion Gain (`Random_AUC − GradCAM_AUC`):** Every model is compared against its **own** random-pixel deletion curve. Positive values mean Grad-CAM identifies pixels that drop confidence faster than random masking.

### Main findings

1. **Baseline relies heavily on background cues:** M1 scores `98.97%` on `PV Orig`, but drops `43.0` points to `55.95%` on `PV LeafOnly` and keeps `0.723` ROC-AUC on silhouette-free background tiles. Its leaf focus sits below the center-Gaussian prior (`61.2%` vs. `61.8%`), deletion faithfulness is near zero (`−0.007`), and PlantDoc accuracy drops to `28.32%`.
2. **CBAM alone does not resolve background shortcuts:** Even with zero-initialized spatial attention and a 10x learning rate, M3 stays at `55.56%` on `PV LeafOnly`, `36.27%` on `PV BgMasked`, and `0.729` ROC-AUC on `PV BgNoShape` (statistically tied with M1). Leaf Focus remains `61.1%`, deletion gain is negative across all 3 seeds (`−0.044 ± 0.023`), and PlantDoc accuracy is `27.33%`.
3. **Organic background augmentation accounts for the main gains:** Pasting segmented leaves onto 22 organic DTD categories (with multi-scale off-center placement and occasional blur) raises `PV LeafOnly` to `94.37%`, pushes Leaf Focus `+12.4` points above the center-Gaussian prior (`74.2%`), and lifts Deletion Gain to `+0.144`. On PlantDoc, **M2** reaches `33.74%` Acc, `23.79%` Macro-F1, `0.739` ROC-AUC, and `0.323` PR-AUC, though absolute field accuracy remains modest.
4. **Adding CBAM provides no extra field gain over Bg-Aug alone:** Switching to a zero-initialized 3x3 reflect-padded spatial conv removed the left-to-right border ramp seen in earlier runs, yet M4's spatial attention map remains nearly flat (`raw [0.73, 0.99]`) and its residual blend weight barely moves from initialization (`alpha = 0.496 ± 0.004`, initialized at `0.50`). Across 3 seeds, M4 (`33.11 ± 0.76%` Acc, `22.87 ± 1.37%` F1, `0.720 ± 0.010` AUC) matches M2 within seed-to-seed variance, indicating that the field improvements come from background augmentation rather than the attention block.

## Calibrated XAI & Grad-CAM

![Focus Ratio and Per-Model Deletion Curves](v3/figures/fig6_xai_focus_and_deletion.png)

![Grad-CAM and Learned Spatial Attention Comparison](v3/figures/fig7_gradcam_2x2_comparison.png)

## Repository Structure

```text
.
├── v3/
│   ├── Int2DL_leaf_disease_shortcut_learning_xai_v3.ipynb  # Main 3-seed Colab notebook with outputs
│   ├── dataset_mapping_summary.csv                         # 8-class PlantVillage <-> PlantDoc counts
│   ├── eval_per_seed.csv                                   # Raw per-seed evaluation metrics
│   ├── eval_3seed_summary.csv                              # Aggregated 3-seed metrics across 6 conditions
│   ├── xai_per_seed.csv                                    # Per-seed focus ratios & deletion AUCs
│   ├── master_results_3seed_mean_std.csv                   # Combined 3-seed summary table
│   ├── run_metadata.json                                   # Exact GPU, runtime, and leaf-area stats
│   ├── figures/                                            # 300 DPI figures (fig1 to fig8)
│   └── uygulama/                                           # Local FastAPI demo (Yaprak Lab)
├── requirements.txt
├── README.md
└── .gitignore
```

## How to Run (Google Colab)

The notebook is self-contained and automatically downloads the 8 tomato classes from PlantVillage (`git sparse-checkout`), the PlantDoc dataset, and DTD textures.

1. Open `v3/Int2DL_leaf_disease_shortcut_learning_xai_v3.ipynb` in Google Colab.
2. Select **Runtime -> Change runtime type -> T4 GPU** (standard RAM is sufficient; RAM cache uses ~730 MB).
3. Run all cells in order. Training all **12 runs** (4 models × 3 seeds × 16 epochs) took **~51 minutes** on a Colab Tesla T4 (`run_metadata.json`) and saves checkpoints, CSVs, and figures to Google Drive (`MyDrive/DL_Project_ShortcutLearning_XAI/v3/`).
4. The final cell launches an interactive **Gradio** demo comparing M1–M4 side by side under live background swaps, low light, motion blur, and background-only probes. With `SKIP_TRAIN_IF_EXISTS = True`, reloading from Drive skips training and opens the demo directly.

## Local Demo (Yaprak Lab)

For offline inspection or live presentations, `v3/uygulama/` provides a local FastAPI web app. It loads the trained `.pt` checkpoints (searched in `v3/uygulama/modeller/`, `v3/checkpoints/`, or `checkpoints/`) and reads the 3-seed CSV summaries from `v3/` to compare M1–M4 side by side under background swaps, leaf-only, background-only, and degraded-capture probes.

```bash
pip install -r requirements.txt
cd v3/uygulama
python app.py
```

The interface opens automatically at `http://127.0.0.1:8000` (pass `--seed 123` or `--seed 2024` to change the Grad-CAM visualization seed; default is `42`).

## References

- S. P. Mohanty, D. P. Hughes, and M. Salathé, "Using deep learning for image-based plant disease detection," *Frontiers in Plant Science*, 2016.
- M. A. Noyan, "Uncovering bias in the PlantVillage dataset," *arXiv:2206.04374*, 2022.
- D. Singh et al., "PlantDoc: A dataset for visual plant disease detection," *ACM IKDD CoDS-COMAD*, 2020.
- S. Woo, J. Park, J.-Y. Lee, and I. S. Kweon, "CBAM: Convolutional block attention module," *ECCV*, 2018.
- R. R. Selvaraju et al., "Grad-CAM: Visual explanations from deep networks via gradient-based localization," *ICCV*, 2017.
- M. Cimpoi et al., "Describing textures in the wild (DTD)," *CVPR*, 2014.
