import {ref,onMounted} from "vue";
import {getMyPermissions} from "../utils/myPermissions";
import {hasPermission,PERM_ACCESS_ADMIN_PANEL} from "../utils/permission";
export function useStaff(){
  const staff=ref<boolean>();
  onMounted(async()=>{staff.value=hasPermission(await getMyPermissions(),PERM_ACCESS_ADMIN_PANEL)});
  return staff;
}
