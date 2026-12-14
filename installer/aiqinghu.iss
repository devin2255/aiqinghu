#define Product "爱情湖"
#define AppExe "Aiqinghu.exe"
[Setup]
AppId=AiqinghuDesktop3D
AppName={#Product}
AppVersion={#AppVersion}
AppPublisher=devin2255
AppPublisherURL=https://github.com/devin2255/aiqinghu
AppUpdatesURL=https://github.com/devin2255/aiqinghu/releases/latest
VersionInfoVersion={#AppVersion}.0
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\Aiqinghu
DisableDirPage=no
UsePreviousAppDir=yes
DisableProgramGroupPage=yes
SetupIconFile=..\assets\aiqinghu-icon.ico
UninstallDisplayIcon={app}\{#AppExe}
UninstallDisplayName=爱情湖
OutputDir=..\dist
OutputBaseFilename=Aiqinghu-Setup-x64
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
SetupMutex=AiqinghuSetupLock
AppMutex=Local\AiqinghuDesktop3DSingleLock
CloseApplications=no
RestartApplications=no

[Languages]
Name: "zhcn"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; GroupDescription: "快捷方式"

[Files]
Source: "..\dist\Aiqinghu.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\LICENSE"; DestDir: "{app}\licenses"; Flags: ignoreversion
Source: "..\web\vendor\LICENSE-three.txt"; DestDir: "{app}\licenses"; Flags: ignoreversion
Source: "..\native\packages\webview2\LICENSE.txt"; DestDir: "{app}\licenses"; DestName: "WebView2-LICENSE.txt"; Flags: ignoreversion
Source: "..\native\packages\webview2\NOTICE.txt"; DestDir: "{app}\licenses"; Flags: ignoreversion

[Icons]
Name: "{userprograms}\爱情湖"; Filename: "{app}\{#AppExe}"
Name: "{userdesktop}\爱情湖"; Filename: "{app}\{#AppExe}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#AppExe}"; Description: "启动爱情湖"; Flags: postinstall nowait skipifsilent

[Code]
const
  RunKey = 'Software\Microsoft\Windows\CurrentVersion\Run';
  RunName = 'AiqinghuDesktop3D';

function StartupCommand: String;
begin
  Result := '"' + ExpandConstant('{app}\{#AppExe}') + '" --aiqinghu-login';
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  Command: String;
begin
  if (CurStep = ssPostInstall) and RegQueryStringValue(HKCU, RunKey, RunName, Command) then
    RegWriteStringValue(HKCU, RunKey, RunName, StartupCommand);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  Command: String;
begin
  if (CurUninstallStep = usUninstall) and RegQueryStringValue(HKCU, RunKey, RunName, Command)
    and (CompareText(Command, StartupCommand) = 0) then
    RegDeleteValue(HKCU, RunKey, RunName);
end;
