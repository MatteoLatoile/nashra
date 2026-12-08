'use strict';
const base = require('./builder.config.cjs');
const runtime = require('./runtime-config.json');
if (runtime.mode !== 'production' || runtime.url !== 'https://usenashra.com/dashboard') throw Error('Store build requires canonical production URL.');
module.exports = { ...base, directories: {...base.directories, output:'../desktop-store-dist'}, win: {...base.win,target:[{target:'dir',arch:['x64']}] } };
