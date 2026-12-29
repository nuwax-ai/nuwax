/**
 * 我的电脑页云电脑能力开关。
 * false：不展示云电脑管理、不请求 my-computers / resources。
 * true：恢复上述入口、组件和接口。
 */
export const ENABLE_CLOUD_COMPUTER = true;

/**
 * 系统管理沙箱配置的 Pod 概览开关。
 * false：不展示 Pod 概览入口，不请求 pod/overview，也不调用 pod/stop。
 * true：恢复入口、抽屉和上述接口。
 */
export const ENABLE_SANDBOX_POD_OVERVIEW = false;
