'use strict';
const xml = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
function validateIdentity(env) {
  const identity = (env.NASHRA_STORE_IDENTITY || '').trim();
  const publisher = (env.NASHRA_STORE_PUBLISHER || '').trim();
  const publisherDisplay = (env.NASHRA_STORE_PUBLISHER_DISPLAY || '').trim();
  const display = (env.NASHRA_STORE_DISPLAY_NAME || '').trim();
  if (!/^[A-Za-z0-9.-]{3,50}$/.test(identity) || /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(identity)) throw Error('Invalid Package/Identity/Name: copy from Partner Center.');
  if (!/^CN=\S/i.test(publisher) || publisher.length > 8192 || /[\x00-\x1f\x7f]/.test(publisher) || publisher.includes('311729368913984317654407730594956997722')) throw Error('Invalid Package/Identity/Publisher: copy from Partner Center.');
  for(const v of [publisherDisplay,display]) if (!v || v.length > 256 || /[\x00-\x1f\x7f]/.test(v)) throw Error('Missing or invalid Store display name.');
  return {identity,publisher,publisherDisplay,display};
}
function storeVersion(v) {
  if (!/^\d+\.\d+\.\d+$/.test(v)) throw Error('Version must have three numeric parts.');
  const p = v.split('.').map(Number);
  if(p.some(n => !Number.isSafeInteger(n)||n<0||n>65535)||p[0]>=65535) throw Error('Invalid Store version.');
  // Store major must be nonzero; map the desktop major to major + 1, monotonically.
  p[0] += 1;
  return p.join('.')+'.0';
}
function manifest(env, version) {
  const {identity,publisher,publisherDisplay,display} = validateIdentity(env);
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"',
    ' xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"',
    ' xmlns:uap3="http://schemas.microsoft.com/appx/manifest/uap/windows10/3"',
    ' xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities" IgnorableNamespaces="uap uap3 rescap">',
    '<Identity Name="'+xml(identity)+'" Publisher="'+xml(publisher)+'" Version="'+storeVersion(version)+'" ProcessorArchitecture="x64" />',
    '<Properties><DisplayName>'+xml(display)+'</DisplayName><PublisherDisplayName>'+xml(publisherDisplay)+'</PublisherDisplayName><Description>Nashra - Planifiez vos publications Telegram</Description><Logo>StoreAssets\\StoreLogo.png</Logo></Properties>',
    '<Resources><Resource Language="fr-FR" /></Resources>',
    '<Dependencies><TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.26100.0" /></Dependencies>',
    '<Applications><Application Id="Nashra" Executable="Nashra.exe" EntryPoint="Windows.FullTrustApplication">',
    '<uap:VisualElements DisplayName="'+xml(display)+'" Description="Planifiez vos publications Telegram" BackgroundColor="#101112" Square150x150Logo="StoreAssets\\Square150x150Logo.png" Square44x44Logo="StoreAssets\\Square44x44Logo.png" />',
    '<Extensions><uap3:Extension Category="windows.protocol"><uap3:Protocol Name="nashra" Parameters="&quot;%1&quot;" /></uap3:Extension></Extensions>',
    '</Application></Applications>',
    '<Capabilities><Capability Name="internetClient" /><rescap:Capability Name="runFullTrust" /></Capabilities>',
    '</Package>',''
  ].join('\n');
}
module.exports = {validateIdentity,storeVersion,manifest};
if(require.main===module) {
  const version=require('./package.json').version;
  const result=manifest(process.env,version);
  if(process.argv[2]) require('node:fs').writeFileSync(process.argv[2],result,'utf8');
  else console.log('Store identity validated: '+storeVersion(version));
}
