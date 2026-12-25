import { setTimeout as wait } from "node:timers/promises";

export async function until(read) {
  for (let i = 0; i < 80; i++) {
    const value = await read();
    if (value) return value;
    await wait(50);
  }
  throw new Error("Timed out waiting for: " + read.toString());
}

// Action popups are browser targets outside Playwright’s tab list.
export async function popupEvaluator(cdp, base) {
  const popup = await until(async () =>
    (await cdp.send("Target.getTargets")).targetInfos.find(
      (t) => t.url === base + "popup.html",
    ),
  );
  const { sessionId } = await cdp.send("Target.attachToTarget", {
    targetId: popup.targetId,
  });
  let commandId = 0;
  function evaluate(expression) {
    const id = ++commandId;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("No response from popup")),
        5000,
      );
      function receive(event) {
        if (event.sessionId !== sessionId) return;
        const data = JSON.parse(event.message);
        if (data.id !== id) return;
        clearTimeout(timeout);
        cdp.off("Target.receivedMessageFromTarget", receive);
        if (data.error || data.result.exceptionDetails)
          reject(new Error(event.message));
        else resolve(data.result.result.value);
      }
      cdp.on("Target.receivedMessageFromTarget", receive);
      cdp
        .send("Target.sendMessageToTarget", {
          sessionId,
          message: JSON.stringify({
            id,
            method: "Runtime.evaluate",
            params: { expression, returnByValue: true },
          }),
        })
        .catch(reject);
    });
  }
  return evaluate;
}
