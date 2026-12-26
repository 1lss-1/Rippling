<script setup lang="ts">
import source from '../../../../scripts/agent-mcp.mjs?raw'
import AppSvgIcon from './layout/AppSvgIcon.vue'
import {showToast} from '../utils/toast'

defineProps<{demo?:boolean}>()
const origin=location.origin
function download(){
  const href=URL.createObjectURL(new Blob([source],{type:'application/octet-stream'}))
  const a=document.createElement('a')
  a.download='agent-mcp.mjs'
  a.href=href
  document.body.append(a)
  a.click()
  a.remove()
  window.setTimeout(()=>URL.revokeObjectURL(href),30000)
}
async function copyOrigin(){
  try {await navigator.clipboard.writeText(origin);showToast('已复制站点地址','success')}
  catch {showToast('请手动复制站点地址','error')}
}
</script>
<template>
  <section class="rounded-2xl border border-subtle p-4 space-y-3">
    <h3 class="flex items-center gap-2 font-bold"><AppSvgIcon name="link" :size="18"/>用 MCP 连接电脑上的 AI</h3>
    <p class="text-ink-secondary leading-6">本地连接器让 Codex 等客户端按你的授权读取和发布内容。需要 Node.js 22 或更高版本。</p>
    <div class="flex flex-wrap items-center gap-4">
      <button type="button" class="rounded-full bg-ink text-canvas font-semibold py-2 px-4" @click="download">下载 MCP 连接器</button>
      <a class="text-primary" href="https://github.com/1lss-1/Rippling/blob/lianyi/integration/PERSONAL_AGENT.md" target="_blank" rel="noreferrer">GitHub 指南 ↗</a>
    </div>
    <details class="leading-6">
      <summary class="cursor-pointer font-semibold">安装、配置与连接测试</summary>
      <ol class="list-decimal ml-5 mt-3 space-y-2 text-ink-secondary break-words">
        <li>在电脑上安装 <a href="https://nodejs.org/zh-cn/download" target="_blank" rel="noreferrer" class="text-primary">Node.js</a>，将下载的 <code>agent-mcp.mjs</code> 存到固定文件夹。</li>
        <li>在正式站用学生账号勾选权限，点击「授权并生成密钥」。弹窗关闭后无法找回原密钥。</li>
        <li>在客户端添加本地 MCP 服务，类型选 stdio，命令填 <code>node</code>，参数填脚本的完整路径。</li>
        <li>在客户端安全设置中添加两个环境变量。<code>LY_AGENT_KEY</code> 填个人密钥，<code>LY_ORIGIN</code> 填正式站地址，不带末尾斜杠。
          <div v-if="!demo" class="break-all"><code>{{origin}}</code> <button class="text-primary" @click="copyOrigin">复制地址</button></div>
          <p v-else class="text-primary">体验站地址不能用于连接。</p>
        </li>
        <li>重启客户端，确认出现 5 个工具。勾选读取权限后，让助手调用 <code>read_inbox</code>。返回空列表也表示连接成功。</li>
      </ol>
      <p class="mt-3">请勿把密钥发到聊天中。遗失时请重新授权，旧密钥和待确认草稿会失效。</p>
    </details>
  </section>
</template>
