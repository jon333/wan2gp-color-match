# Color Match for Wan2GP

Color Match corrects unwanted hue shifts and color casts in an edited image. It uses the first loaded reference image as the color guide and lets you preview the correction before applying it.

## Screenshot

## Screenshots

| Original reference image | Edited image before correction |
|:---:|:---:|
| <img src="https://github.com/user-attachments/assets/c4d2a9c3-7bfb-499b-9454-9ebda63bc86c" alt="Original reference image" width="320"> | <img src="https://github.com/user-attachments/assets/06aac181-0cb5-4ff1-b78e-667b6fa75781" alt="Edited image before color correction" width="320"> |

### 3. Color Match preview
<img width="450" alt="Color Match preview showing the corrected colors" src="https://github.com/user-attachments/assets/2242a5c8-ea9e-40f4-808e-abdd9873682a" />

## How to use

1. Load a reference image in Wan2GP and generate an edit. If you load several references, Color Match uses the first one.
2. Select the result you want to correct and click **Color Match**.
3. Adjust **Strength** and move the comparison slider across the image to inspect the correction.
4. Click **Apply to Result**. The corrected image appears in the result preview, where you can view it in fullscreen. A corrected copy is also saved in the output folder.

## Manual installation

1. On this repository’s main page, click **Code → Download ZIP**.
2. Extract the ZIP and rename the folder containing `plugin_info.json` to `wan2gp-color-match`.
3. Place that folder inside your Wan2GP `plugins` folder. The file should now be at `plugins/wan2gp-color-match/plugin_info.json`.
4. Restart Wan2GP and refresh the browser page.
