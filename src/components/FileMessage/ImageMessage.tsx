import { FC, useEffect, useState } from "react";
import { LineWobble, Ping } from "@uiball/loaders";
import toast from "react-hot-toast";
import { shallowEqual } from "react-redux";

import { useAppSelector } from "@/app/store";
import { cn, getDefaultSize, isMobile } from "@/utils";
import ExpiredMessage from "./ExpiredMessage";

type Props = {
  uploading: boolean;
  progress: number;
  thumbnail: string;
  download: string;
  content: string;
  properties: { width?: number; height?: number; name?: string; content_type?: string; size?: number };
};

function computeStickerSize(
  naturalW: number,
  naturalH: number,
  maxPx: number
): { width: number; height: number } {
  if (!naturalW || !naturalH) return { width: 0, height: 0 };
  // Never upscale small stickers (e.g. 46x69 or 90x90 yellow-face emojis)
  if (Math.max(naturalW, naturalH) <= maxPx) {
    return { width: naturalW, height: naturalH };
  }
  const scale = maxPx / Math.max(naturalW, naturalH);
  return {
    width: Math.max(24, Math.round(naturalW * scale)),
    height: Math.max(24, Math.round(naturalH * scale)),
  };
}

const ImageMessage: FC<Props> = ({
  uploading,
  progress,
  thumbnail,
  download,
  content,
  properties,
}) => {
  const url = thumbnail || content;
  const uid = useAppSelector((store) => store.authData.user?.uid, shallowEqual);
  const token = useAppSelector((store) => store.authData.token, shallowEqual);

  const [status, setStatus] = useState<"loading" | "error" | "loaded">("loading");
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({
    w: properties?.width || 0,
    h: properties?.height || 0,
  });
  const [collecting, setCollecting] = useState(false);

  const fname = (properties?.name || "").toLowerCase();
  const isNamedSticker = fname.includes("sticker");
  const isSmallImage =
    naturalSize.w > 0 && naturalSize.h > 0 && Math.max(naturalSize.w, naturalSize.h) <= 180;
  const isSticker = isNamedSticker || isSmallImage;

  const stickerMax = isMobile() ? 112 : 140;
  const { width = 0, height = 0 } = isSticker
    ? computeStickerSize(naturalSize.w, naturalSize.h, stickerMax)
    : getDefaultSize(properties, {
        min: 200,
        max: isMobile() ? 300 : 480,
      });

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth && img.naturalHeight) {
        setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
      }
      setStatus("loaded");
    };
    img.onerror = () => {
      setStatus("error");
    };
    img.src = url;
  }, [url]);

  const handleCollect = async (ev: React.MouseEvent) => {
    ev.stopPropagation();
    if (collecting) return;
    const rawUrl = content || url;
    if (!rawUrl || !rawUrl.includes("/api/resource/file")) return;
    setCollecting(true);
    try {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (uid) headers["X-VC-UID"] = String(uid);
      const authToken =
        token || (localStorage.getItem("VOCECHAT_TOKEN") || "").replace(/^"|"$/g, "");
      if (authToken) headers["x-api-key"] = authToken;

      // Strip origin if absolute so backend validates /api/resource/file cleanly
      const relUrl = rawUrl.startsWith("http")
        ? new URL(rawUrl).pathname + new URL(rawUrl).search
        : rawUrl;

      const r = await fetch("/_stickers/collect", {
        method: "POST",
        headers,
        body: JSON.stringify({ url: relUrl, category: "默认" }),
      });
      if (!r.ok) throw new Error("collect failed");
      const data = await r.json();
      if (data.duplicate_in === "shared") {
        toast("公共表情库里已经存在这张表情了 🌐");
      } else if (data.duplicate_in === "mine") {
        toast("「我的」表情库里已经收藏过这张了");
      } else {
        toast.success("已收藏到「我的」表情库 ★");
      }
    } catch {
      toast.error("收藏失败");
    } finally {
      setCollecting(false);
    }
  };

  if (status == "error") return <ExpiredMessage type="image" url={url} />;
  const noSize = !width && !properties?.width;
  const canCollect = !uploading && (content || url).includes("/api/resource/file");

  return (
    <div
      className={cn(
        "group/img relative overflow-hidden inline-block",
        isSticker && "rounded-lg"
      )}
      style={{
        width: width ? `${width}px` : "",
        height: height ? `${height}px` : "",
        maxWidth: isSticker ? `${stickerMax}px` : undefined,
        maxHeight: isSticker ? `${stickerMax}px` : undefined,
      }}
    >
      {uploading && (
        <div className="absolute left-0 top-0 w-full h-full bg-white/50 flex flex-col justify-center items-center gap-1">
          <Ping size={45} speed={2} color="#555" />
          <span className="text-xs text-gray-500">{progress}%</span>
        </div>
      )}
      {status == "loading" ? (
        <div className="w-full h-full min-w-[64px] min-h-[64px] flex-center bg-primary-50/80 dark:bg-primary-900/70">
          <LineWobble />
        </div>
      ) : (
        <>
          <img
            className={cn(
              "cursor-zoom-in preview",
              isSticker ? "w-full h-full object-contain" : "h-auto w-full object-cover",
              noSize && "w-auto h-full"
            )}
            data-meta={JSON.stringify(properties)}
            data-origin={content}
            data-download={download}
            src={url}
          />
          {canCollect && (
            <button
              type="button"
              title="收藏到我的表情包"
              disabled={collecting}
              onClick={handleCollect}
              className="absolute top-1 right-1 opacity-0 group-hover/img:opacity-100 md:opacity-0 focus:opacity-100 transition-opacity px-1.5 py-0.5 rounded-full bg-black/65 hover:bg-primary-500 text-white text-[11px] leading-tight shadow"
            >
              ★
            </button>
          )}
        </>
      )}
    </div>
  );
};

export default ImageMessage;
