import {defineConfig,devices} from '@playwright/test';
export default defineConfig({testDir:'./tests/restore-browser',workers:1,timeout:60000,use:{baseURL:'http://127.0.0.1:3001',trace:'off',screenshot:'off',video:'off'},projects:[{name:'chromium',use:devices['Desktop Chrome']},{name:'mobile',use:devices['Pixel 7']}],reporter:'list'});
