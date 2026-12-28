/**
 * 云电脑相关能力总开关。
 * false：我的电脑不展示云电脑管理、不请求 my-computers / resources；
 * 系统管理的沙箱配置不展示 Pod 概览，也不请求 pod/overview、pod/stop。
 * true：恢复上述入口、组件和接口。
 */
export const ENABLE_CLOUD_COMPUTER = false;
