import React, { FC, useEffect, useState } from "react";
import Tooltip from "./Tooltip";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let cachedPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<() => void>();

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    cachedPrompt = e as BeforeInstallPromptEvent;
    promptListeners.forEach((fn) => fn());
  });
  window.addEventListener("appinstalled", () => {
    cachedPrompt = null;
    promptListeners.forEach((fn) => fn());
  });
}

function isStandalonePWA(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

const InstallIcon: FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </svg>
);

interface Props {
  variant: "sidebar" | "mobile";
}

const PWAInstallButton: FC<Props> = ({ variant }) => {
  const [installed, setInstalled] = useState<boolean>(() => isStandalonePWA());
  const [, forceUpdate] = useState(0);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    const onChange = () => {
      setInstalled(isStandalonePWA());
      forceUpdate((n) => n + 1);
    };
    promptListeners.add(onChange);
    const mq = window.matchMedia("(display-mode: standalone)");
    mq.addEventListener?.("change", onChange);
    return () => {
      promptListeners.delete(onChange);
      mq.removeEventListener?.("change", onChange);
    };
  }, []);

  if (installed) return null;

  const handleClick = async () => {
    if (cachedPrompt) {
      await cachedPrompt.prompt();
      const choice = await cachedPrompt.userChoice;
      if (choice.outcome === "accepted") {
        cachedPrompt = null;
        setInstalled(true);
      }
      return;
    }
    setGuideOpen(true);
  };

  const isIOSDevice =
    typeof navigator !== "undefined" &&
    /iPad|iPhone|iPod/.test(navigator.userAgent);

  return (
    <>
      {variant === "sidebar" ? (
        <button
          type="button"
          onClick={handleClick}
          className="flex items-center justify-center px-3 py-2 text-gray-600 dark:text-gray-300 rounded-lg md:hover:bg-gray-800/10 dark:md:hover:bg-white/10 transition"
        >
          <Tooltip tip="安装到桌面 (PWA)">
            <InstallIcon className="w-5 h-5" />
          </Tooltip>
        </button>
      ) : (
        <li>
          <button
            type="button"
            onClick={handleClick}
            className="flex flex-col gap-1 items-center text-gray-500 active:text-primary-500"
          >
            <InstallIcon className="w-6 h-6" />
            <span className="text-xs">安装</span>
          </button>
        </li>
      )}

      {guideOpen && (
        <div
          onClick={() => setGuideOpen(false)}
          className="fixed inset-0 z-[9999] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs rounded-2xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 p-4 shadow-2xl text-gray-800 dark:text-gray-100 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">添加到主屏幕（独立 App 体验）</span>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 text-sm px-1"
              >
                ✕
              </button>
            </div>
            {isIOSDevice ? (
              <ol className="text-xs text-gray-600 dark:text-gray-300 space-y-2 leading-relaxed list-decimal pl-4">
                <li>
                  请使用 <strong>Safari</strong> 浏览器打开本页面。
                </li>
                <li>
                  点击屏幕底部中间的 <strong>分享按钮</strong>（方框向上箭头）。
                </li>
                <li>
                  向下滑动并点击 <strong>「添加到主屏幕」</strong>，再点右上角「添加」即可。
                </li>
              </ol>
            ) : (
              <ol className="text-xs text-gray-600 dark:text-gray-300 space-y-2 leading-relaxed list-decimal pl-4">
                <li>
                  点击浏览器右上角菜单（<strong>⋮</strong> 或地址栏右侧的安装图标）。
                </li>
                <li>
                  选择 <strong>「安装应用」</strong> 或 <strong>「添加到主屏幕」</strong>。
                </li>
                <li>添加后即可像原生 App 一样全屏运行，并完整保留表情包功能。</li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="w-full py-2 rounded-lg bg-primary-400 hover:bg-primary-500 text-white text-xs font-medium"
            >
              知道了
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default PWAInstallButton;
