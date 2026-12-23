# Background Shortcut Learning in Tomato Leaf Disease Classification

Course project for **Introduction to Deep Learning**

- Süleyman Efe Polat - 152120221169
- İsim Soyisim - Öğrenci No
- İsim Soyisim - Öğrenci No

CNNs trained on lab-collected PlantVillage images often reach 98–99% accuracy, but their performance drops sharply on field photographs because studio backgrounds, lighting, and shadows correlate with class labels. We test whether spatial attention (CBAM), organic background replacement, or both reduce this reliance through a 2x2 factorial ablation on 8 tomato classes. Out-of-domain generalization is evaluated on 744 unseen PlantDoc field images, alongside quantitative Grad-CAM analysis.

![2x2 Ablation Summary](v2/figures/fig3_2x2_summary.png)

## 2x2 Ablation Results (v2)

All four models use an ImageNet-pretrained ResNet18 backbone (frozen `conv1`–`layer2`, fine-tuned `layer3`–`layer4`, 16 epochs, AdamW `lr=3e-4`, seed `42`) trained on 1,960 balanced PlantVillage images (8 tomato classes x 350 images each; 70/15/15 split). All 744 matching PlantDoc images are held out exclusively for external evaluation.

| Model | CBAM | Bg-Aug | PV Orig Acc (%) | PV LeafOnly Acc (%) | PV BgMasked Acc (%) | PV BgNoShape ROC-AUC | PlantDoc Acc (%) | PlantDoc F1 (%) | PlantDoc ROC-AUC | Leaf Focus (%) | Deletion AUC |
|---|:---:|:---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| M1: Baseline | No | No | 98.57 | 60.71 | 37.62 | 0.7551 | 26.08 | 17.38 | 0.6635 | 59.4 ± 10.5 | 0.3935 |
| M2: Bg-Aug only | No | Yes | 97.86 | 94.05 | 19.29 | **0.5789** | 34.01 | 22.49 | **0.7419** | **73.4 ± 11.0** | 0.2705 |
| M3: CBAM only | Yes | No | **99.05** | 50.95 | 38.33 | 0.6718 | 29.30 | 19.05 | 0.6788 | 61.3 ± 10.8 | 0.4225 |
| M4: CBAM + Bg-Aug | Yes | Yes | 97.62 | **95.95** | **14.52** | 0.6079 | **35.08** | **25.95** | 0.7034 | 73.1 ± 10.8 | **0.2623** |

*`PV BgNoShape` tiles background patches from the same image so no leaf pixels or silhouette remain (chance: 12.5% Acc / 0.50 ROC-AUC). Lower Deletion AUC indicates that masking the top Grad-CAM pixels reduces model confidence faster.*

### Main findings

1. **Baseline relies heavily on background cues:** M1 drops 37.9 points when the studio background is neutralized (`98.57% -> 60.71%`). It still retains `0.755` ROC-AUC on silhouette-free background tiles and falls to `26.08%` on PlantDoc.
2. **Attention alone increases background reliance:** M3 reaches the highest in-domain accuracy (`99.05%`), yet drops 48.1 points on `PV_LeafOnly` (`50.95%`), scores highest on `PV_BgMasked` (`38.33%`), and performs worse than random pixel masking on the deletion faithfulness curve (`0.4225`).
3. **Organic background replacement reduces background reliance:** Pasting segmented leaves onto 22 organic DTD texture categories (with multi-scale off-center placement and occasional blur) raises `PV_LeafOnly` to `94.05–95.95%` and shifts roughly 14 points more Grad-CAM energy onto the leaf (`59.4% -> 73.4%`). On PlantDoc, M4 gains `+9.0` points in accuracy and `+8.6` points in Macro-F1 over M1, though overall field accuracy remains limited (`35.08%`).
4. **Inspected field errors focus on leaf lesions:** On M2's most confident PlantDoc mistakes, Grad-CAM stays on the leaf spots rather than soil, blue backdrops, or photographer watermarks. Qualitatively, the remaining field errors appear tied to visual overlap among brown-spot diseases (`Bacterial_spot`, `Early_blight`, `Septoria_leaf_spot`) and multi-leaf framing.

## Quantitative XAI & Grad-CAM

![Focus Ratio and Deletion Curves](v2/figures/fig6_xai_focus_and_deletion.png)

![Grad-CAM Comparison](v2/figures/fig7_gradcam_2x2_comparison.png)

## From v1 to v2

Inspecting the v1 heatmaps uncovered two problems. A 7x7 zero-padded spatial attention conv on the 7x7 `layer4` feature map introduced a left-to-right shading ramp, and a serial CBAM block between `layer3` and `layer4` disrupted pretrained feature scales. As a result, v1 M4 reached only `30.78%` accuracy and `19.56%` Macro-F1 on PlantDoc. For v2, we replaced this setup with a single 3x3 reflect-padded residual CBAM after `layer4`, removed artificial and striped DTD textures from `Bg-Aug`, added multi-scale leaf placement, and extended training to 16 epochs. These changes raised M4 to `35.08%` accuracy (`+4.3`) and `25.95%` Macro-F1 (`+6.4`) on PlantDoc.

## Repository Structure

```text
.
├── Int2DL-leaf-disease-shortcut-learning-xai.ipynb  # Main Colab notebook with outputs (v2)
├── v2/
│   ├── dataset_mapping_summary.csv                  # 8-class PlantVillage <-> PlantDoc counts
│   ├── eval_all_conditions.csv                      # Metrics across all 6 test conditions
│   ├── master_results_2x2_xai.csv                   # Summary table (performance + XAI)
│   └── figures/                                     # 300 DPI figures (fig1 to fig8)
├── requirements.txt
├── README.md
└── .gitignore
```

## How to Run (Google Colab)

The notebook is self-contained and automatically downloads the 8 tomato folders from PlantVillage (`git sparse-checkout`), the PlantDoc external test set, and DTD textures.

1. Open `Int2DL-leaf-disease-shortcut-learning-xai.ipynb` in Google Colab.
2. Select **Runtime -> Change runtime type -> T4 GPU** (standard RAM is enough).
3. Run the cells in order. Training all four models takes ~15–18 minutes on a T4 and saves checkpoints, CSVs, and figures to Google Drive (`MyDrive/DL_Project_ShortcutLearning_XAI/v2/`).
4. The final cell launches an interactive **Gradio** app to test M1–M4 side by side under live background swaps, low light, motion blur, and background-only probes. With `SKIP_TRAIN_IF_EXISTS = True`, rerunning later loads the saved checkpoints directly without retraining.

## References

- S. P. Mohanty, D. P. Hughes, and M. Salathé, "Using deep learning for image-based plant disease detection," *Frontiers in Plant Science*, 2016.
- M. A. Noyan, "Uncovering bias in the PlantVillage dataset," *arXiv:2206.04374*, 2022.
- D. Singh et al., "PlantDoc: A dataset for visual plant disease detection," *ACM IKDD CoDS-COMAD*, 2020.
- S. Woo, J. Park, J.-Y. Lee, and I. S. Kweon, "CBAM: Convolutional block attention module," *ECCV*, 2018.
- R. R. Selvaraju et al., "Grad-CAM: Visual explanations from deep networks via gradient-based localization," *ICCV*, 2017.
- M. Cimpoi et al., "Describing textures in the wild (DTD)," *CVPR*, 2014.
