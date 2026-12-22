[Setup]
AppId={{4F6113C8-1AD4-48A3-AD91-353BC6522394}
AppName=PatternStudio
AppVersion={#AppVersion}
AppPublisher=PatternStudio
AppPublisherURL=https://github.com/MaxDrLove/PatternStudio
DefaultDirName={localappdata}\Programs\PatternStudio
DefaultGroupName=PatternStudio
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64os
ArchitecturesInstallIn64BitMode=x64os
MinVersion=10.0.19041
SetupIconFile=..\ui\Assets\PatternStudio.ico
UninstallDisplayIcon={app}\PatternStudio.exe
InfoBeforeFile={#PayloadDir}\Getting-Started.txt
OutputDir={#OutputDir}
OutputBaseFilename={#OutputName}
Compression=lzma2
SolidCompression=yes

[Files]
Source: "{#PayloadDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\PatternStudio"; Filename: "{app}\PatternStudio.exe"; WorkingDir: "{app}"
