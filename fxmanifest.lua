name 'ox_banking'
author 'Overextended'
version '1.0.6'
license 'MIT'
repository 'https://github.com/overextended/ox_banking.git'
description 'Banking system for ox_core'
fx_version 'cerulean'
game 'gta5'
ui_page 'dist/web/index.html'
lua54 'yes'
provide 'esx_banking'

files {
	'dist/web/assets/inter-cyrillic-ext-wght-normal-msQlbvh4.woff2',
	'dist/web/assets/inter-cyrillic-wght-normal-2agz58b6.woff2',
	'dist/web/assets/inter-greek-ext-wght-normal-B3KD7d9_.woff2',
	'dist/web/assets/inter-greek-wght-normal-Cya7PFu9.woff2',
	'dist/web/assets/inter-latin-ext-wght-normal-D1UEuuI2.woff2',
	'dist/web/assets/inter-latin-wght-normal-B-_oQOMI.woff2',
	'dist/web/assets/inter-vietnamese-wght-normal-DhWuCktV.woff2',
	'dist/web/index.html',
	'dist/web/script.js',
	'dist/web/styles.css',
	'data/atms.json',
	'data/banks.json',
	'data/config.json',
	'locales/*.json',
}

dependencies {
	'/server:7290',
	'/onesync',
	'es_extended',
	'ox_lib',
	'oxmysql',
	'esx_addonaccount',
}

client_scripts {
	'@ox_lib/init.lua',
	'src/client/client.lua',
	'dist/client.js',
}

server_scripts {
	'@oxmysql/lib/MySQL.lua',
	'@ox_lib/init.lua',
	'src/server/esx.lua',
	'dist/server.js',
}
