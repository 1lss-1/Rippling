export const sections = [
  {id:'profile',group:'个人与安全',title:'个人资料',hint:'头像、用户名和个性签名',icon:'user',keywords:'名字 牌子 昵称'},
  {id:'security',group:'个人与安全',title:'账号与安全',hint:'修改密码、登录设备和退出登录',icon:'lock',keywords:'注销 解绑 主设备'},
  {id:'privacy',group:'个人与安全',title:'提问与隐私',hint:'提问箱开关、谁可以向我提问',icon:'shield',keywords:'粉丝 匿名'},
  {id:'appearance',group:'使用偏好',title:'外观与动效',hint:'深色模式、其他装扮和减少动画',icon:'sun',keywords:'主题 日夜 夜间 节日 系统 星间舞台 试衣间'},
  {id:'reading',group:'使用偏好',title:'阅读与发布',hint:'字号、首页布局、图片加载和私信发送',icon:'sliders',keywords:'字体 省流量 回车 弹窗 发帖 双列 瀑布流'},
  {id:'agent',group:'工具与帮助',title:'个人 Agent',hint:'MCP 下载、密钥与 AI 回复设置',icon:'link',keywords:'屏蔽 机器人 授权 草稿 助手 API'},
  {id:'about',group:'工具与帮助',title:'帮助与关于',hint:'使用引导、反馈和版本信息',icon:'helpCircle',keywords:'GitHub 举报 教程'},
]
export const settingsPage=(hash:string)=>sections.find(s=>'#'+s.id===hash)
