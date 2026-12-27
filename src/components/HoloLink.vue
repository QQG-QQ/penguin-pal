<script setup lang="ts">
import {ip,pin,readAloud,enabled,status,connect,speak} from '../lib/holo'
</script>
<template>
 <section class="holo">
  <strong>桌面屏幕</strong><small role="status">{{status}}</small>
  <input aria-label="设备 IP" placeholder="Wi-Fi 页的设备 IP" v-model.trim="ip" :disabled="enabled" maxlength="15"/>
  <input aria-label="设备 PIN" placeholder="设备设置页 PIN" type="password" autocomplete="off" v-model="pin" maxlength="6" :disabled="enabled" @keydown.enter="connect"/>
  <button @click="connect">{{enabled?'断开':'连接'}}</button>
  <button :disabled="!enabled" @click="speak('你好，我是你的桌宠。',true)">试音</button>
  <label><input type="checkbox" v-model="readAloud" :disabled="!enabled"/>用屏幕喇叭朗读气泡和回复</label>
  <small>仅限可信局域网，传输未加密。重启设备后重新输入 PIN。</small>
 </section>
</template>
<style scoped>
.holo{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:10px;background:#eef7fc;border-radius:12px;color:#214761;font-size:12px}
.holo>input,.holo>label,.holo>small:last-child{grid-column:1/-1;min-width:0}
.holo>input{padding:6px;border:1px solid #bdd6e4;border-radius:7px}
.holo>button{background:#216888;color:white;border:0;border-radius:8px;padding:6px;cursor:pointer}
.holo>button:disabled{opacity:.5}
</style>