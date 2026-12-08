'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {manifest,storeVersion,validateIdentity}=require('../store-manifest.cjs');
const env={NASHRA_STORE_IDENTITY:'Example.Nashra',NASHRA_STORE_PUBLISHER:'CN=Example',NASHRA_STORE_PUBLISHER_DISPLAY:'Example & Co',NASHRA_STORE_DISPLAY_NAME:'Nashra'};
test('manifest contains identity, version, x64, full trust and protocol activation',()=>{
 const value=manifest(env,'0.1.1');
 for(const part of ['Name="Example.Nashra"','Publisher="CN=Example"','Version="1.1.1.0"','ProcessorArchitecture="x64"','Example &amp; Co','EntryPoint="Windows.FullTrustApplication"','Name="runFullTrust"','Name="nashra" Parameters="&quot;%1&quot;"','StoreAssets\\StoreLogo.png','StoreAssets\\Square44x44Logo.png']) assert.ok(value.includes(part),part);
});
test('identity is required and markup is escaped',()=>{
 assert.throws(()=>validateIdentity({}));
 assert.throws(()=>validateIdentity({...env,NASHRA_STORE_IDENTITY:'bad name'}));
 assert.throws(()=>validateIdentity({...env,NASHRA_STORE_PUBLISHER:'CN=Test, OID.2.25.311729368913984317654407730594956997722=1'}));
 assert.ok(manifest({...env,NASHRA_STORE_DISPLAY_NAME:'Nashra <test>'},'1.0.0').includes('Nashra &lt;test&gt;'));
});
test('version is four part Store format and revision is reserved',()=>{
 assert.equal(storeVersion('1.2.3'),'2.2.3.0');
 for(const value of ['1.2.3-beta','1.2.65536','65535.0.0','1.2']) assert.throws(()=>storeVersion(value));
});
