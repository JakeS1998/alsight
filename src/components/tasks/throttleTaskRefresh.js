export default function throttleTaskRefresh(refresh) {
  let timer, lastRefresh = 0;
  return {
    schedule() {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        lastRefresh = Date.now();
        refresh();
      }, Math.max(500, 20000 - (Date.now() - lastRefresh)));
    },
    cancel() { clearTimeout(timer); timer = null; },
  };
}