export function mergeCloudSyncViewState(next, current) {
  return {
    ...next,
    pushEnabled: Boolean(next?.account && next.account === current?.account && current?.pushEnabled),
  };
}
