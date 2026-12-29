import { createApp } from 'vue'

if (new URLSearchParams(location.search).has('world')) {
  void import('./components/PetWorld.vue').then(({default:World})=>createApp(World).mount('#app'))
} else if (import.meta.env.VITE_PENGUIN_LEGACY === '1') {
  void import('./App.vue').then(({ default: App }) => createApp(App).mount('#app'))
} else {
  void import('./CompanionApp.vue').then(({default:CompanionApp})=>createApp(CompanionApp).mount('#app'))
}
