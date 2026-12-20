import { ref } from "vue";

const key = "lianyi.home.layout";
export const layoutEnabled = import.meta.env.VITE_LIANYI_PILOT !== "0";

export function useFeedLayout() {
  const discovery = ref(false);
  try {
    discovery.value = layoutEnabled && localStorage.getItem(key) === "grid";
  } catch { /* 浏览器不允许保存偏好时仍可切换 */ }

  function setLayout(grid: boolean) {
    discovery.value = grid;
    try {
      localStorage.setItem(key, grid ? "grid" : "list");
    } catch { /* 仅当前页面生效 */ }
  }
  return { discovery, setLayout };
}
