// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  css: ['~/assets/styles/main.css'],
  runtimeConfig: {},
  devServer: {
    host: '0.0.0.0',
  },
  vite: {
    server: {
      // names other than localhost this dev server may be opened by: DEV_HOSTS=name1,name2 in .env
      allowedHosts: process.env.DEV_HOSTS?.split(',') ?? [],
    },
  },
})