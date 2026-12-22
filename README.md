# PatternStudio

**From first pattern to cutting table.** PatternStudio is a Windows garment-design workspace for drafting patterns, previewing fit, digitizing embroidery, and preparing production.

[Project website](https://maxdrlove.github.io/PatternStudio/) · [Detailed guide in French](README.fr.md) · [Privacy notice](ui/studio/Privacy.language-en-US.txt)

> **Project files stay on your computer.** PatternStudio works locally and does not require an account or a hosted service. Projects are saved as `.patproj` files.

## See it in action

The following screenshots show the English interface with the included sample project. Select a screenshot to view it at full size.

| 2D pattern drafting | 3D fitting preview |
| --- | --- |
| [![PatternStudio's 2D drafting workspace showing the Everyday T-shirt pattern pieces](docs/screenshots/pattern-drafting.jpg)](docs/screenshots/pattern-drafting.jpg) | [![A fabric preview of the sample T-shirt on a 3D mannequin](docs/screenshots/fitting.jpg)](docs/screenshots/fitting.jpg) |

| Embroidery digitizing | Fabric cutting layout |
| --- | --- |
| [![Embroidery workspace with a multicolor star motif in the hoop](docs/screenshots/embroidery.jpg)](docs/screenshots/embroidery.jpg) | [![Optimized placement of T-shirt pattern pieces in the cutting workspace](docs/screenshots/cutting.jpg)](docs/screenshots/cutting.jpg) |

## What you can do

| Workspace | Highlights |
| --- | --- |
| **2D pattern drafting** | Draft and edit pieces, inspect measurements and seam allowances, grade sizes, print at scale, and export SVG, DXF, or HP-GL. |
| **Fabrics and 3D fitting** | Select compatible fabric constructions and threads, preview a garment on a mannequin, and compare estimated fit. |
| **Embroidery** | Draw with pixel-aware tools, compose motifs with stamps and borders, place designs on a garment, and export Tajima DST stitch data. |
| **Cutting and workshop** | Optimize fabric layouts, track materials and prototypes, and assemble production and technical-pack information. |
| **Overlocker setup** | Prepare adjustment guides and test templates. These are **not executable machine programs**. |

## Get started

### Windows app

Download the Windows x64 installer or portable ZIP from the [latest GitHub release](https://github.com/MaxDrLove/PatternStudio/releases/latest):

- **Installer (`*-setup.exe`):** Run setup to install for your Windows user, then launch PatternStudio from the Start menu. Remove it through Windows Settings.
- **Portable ZIP:** Extract the **entire** archive, keep the `studio` folder and DLLs next to `PatternStudio.exe`, and run the executable.

Both packages require the [Windows runtimes listed in the getting-started guide](tools/Getting-Started.txt); the executables are unsigned. On the Dashboard, open **Seasonal examples** and choose **Open a copy** to try a sample without replacing your project.

### Build from source

Install Visual Studio 2026 with the **Desktop development with C++** workload (MSVC v145), Windows 10 SDK `10.0.26100.0`, Windows App Runtime 1.7 (x64), WebView2 Runtime, and Node.js with npm (22.12 or later recommended).

Open [PatternStudio.slnx](PatternStudio.slnx) and build **Release | x64**, or run these commands in PowerShell from the repository root:

```powershell
.\tools\MSBuild.ps1 .\PatternStudio.slnx /restore /p:Configuration=Release /p:Platform=x64
& .\build\ui\Release\PatternStudio.exe
```

### Build the Windows installer

With the build prerequisites above, PowerShell 7.2 or newer, and [Inno Setup 6](https://jrsoftware.org/isinfo.php), run:

```powershell
pwsh -File .\tools\Build-Release.ps1 -Installer
```

The script writes the installer, portable ZIP, and their SHA-256 checksum files to `build\release`. Omit `-Installer` to build only the portable ZIP without Inno Setup.

### Run the studio's JavaScript checks

With Node.js and npm installed, run the focused fast suite or the full test suite:

```powershell
npm --prefix ui\studio run test:fast
npm --prefix ui\studio test
```

The browser suite uses Microsoft Edge:

```powershell
npm --prefix ui\studio run test:browser
```

## Privacy and AI

GitHub Copilot assisted with development and documentation. **No external AI service is enabled in the supplied application**, and PatternStudio does not send your projects to Copilot. Optional adapters may be added separately; any processing and privacy practices then depend on the chosen provider. Read the [English privacy notice](ui/studio/Privacy.language-en-US.txt).

## Documentation and website

- [Project homepage and screenshots](https://maxdrlove.github.io/PatternStudio/)
- [Detailed user and developer guide (French)](README.fr.md)
- [GitHub Pages source](docs/index.html)
- [Windows package prerequisites](tools/Getting-Started.txt)

The website is published from the `docs` folder using GitHub Pages.

## License

No license granting permission to reuse, modify, or redistribute PatternStudio has been declared. Public repository visibility does **not** make the project open source or grant reuse rights. Third-party dependencies retain their own licenses.
