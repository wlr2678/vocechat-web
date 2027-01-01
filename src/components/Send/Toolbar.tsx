import { ChangeEvent, FC, useRef } from "react";
import { useTranslation } from "react-i18next";

import { ChatContext } from "@/types/common";
import useUploadFile from "@/hooks/useUploadFile";
import AddIcon from "@/assets/icons/add.solid.svg";
import ExitFullscreenIcon from "@/assets/icons/fullscreen.exit.svg";
import FullscreenIcon from "@/assets/icons/fullscreen.svg";
import MarkdownIcon from "@/assets/icons/markdown.svg";
import SendIcon from "@/assets/icons/send.svg";
import Tooltip from "../Tooltip";

/** Distinct peeled-corner Sticker SVG icon matching VoceChat's icon aesthetic */
const StickerIcon: FC<{ active?: boolean }> = ({ active }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={
      active
        ? "w-5 h-5 text-primary-400"
        : "w-5 h-5 text-gray-500 dark:text-gray-300 hover:text-primary-400"
    }
  >
    <path d="M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z" />
    <path d="M14 3v4a2 2 0 0 0 2 2h4" />
    <path d="M8 13h.01" />
    <path d="M12 13h.01" />
    <path d="M8 16.5c1 1 3 1 4 0" />
  </svg>
);

type Props = {
  sendMessages: () => void;
  toggleMarkdownFullscreen: () => void;
  fullscreen: boolean;
  toggleMode: () => void;
  mode: "markdown" | "text";
  to: number;
  context: ChatContext;
  sendVisible: boolean;
  stickersOpen?: boolean;
  toggleStickers?: () => void;
};
const Toolbar: FC<Props> = ({
  sendMessages,
  sendVisible,
  toggleMarkdownFullscreen,
  fullscreen,
  toggleMode,
  mode,
  to,
  context,
  stickersOpen,
  toggleStickers
}) => {
  const { t } = useTranslation();
  const { addStageFile } = useUploadFile({ context, id: to });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const handleUpload = (evt: ChangeEvent<HTMLInputElement>) => {
    if (!evt.target.files) return;
    const files = Array.from(evt.target.files);
    const filesData = files.map((file) => {
      const { size, type, name } = file;
      const url = URL.createObjectURL(file);
      return { size, type, name, url };
    });
    addStageFile(filesData);
    // @ts-ignore
    fileInputRef.current.value = null;
    // @ts-ignore
    fileInputRef.current.value = "";
  };

  const isMarkdown = mode == "markdown";
  return (
    <div className="flex items-center justify-end gap-1 md:gap-2 shrink-0">
      {/* Hide Markdown toggle on narrow mobile screens to keep bottom bar clean & spacious */}
      <div className="hidden md:flex items-center cursor-pointer gap-2.5">
        <Tooltip placement="top" tip="Markdown">
          <button
            type="button"
            onClick={toggleMode}
            className="w-7 h-7 rounded-lg flex items-center justify-center hover:bg-gray-300/60 dark:hover:bg-gray-500/40 transition"
          >
            <MarkdownIcon
              className={isMarkdown ? "fill-primary-400" : "dark:fill-gray-300"}
            />
          </button>
        </Tooltip>
        {isMarkdown &&
          (fullscreen ? (
            <Tooltip placement="top" tip="Exit Fullscreen">
              <ExitFullscreenIcon
                onClick={toggleMarkdownFullscreen}
                className="dark:fill-gray-300"
              />
            </Tooltip>
          ) : (
            <Tooltip placement="top" tip="Fullscreen">
              <FullscreenIcon onClick={toggleMarkdownFullscreen} className="dark:fill-gray-300" />
            </Tooltip>
          ))}
      </div>
      {!isMarkdown && (
        <>
          {toggleStickers && (
            <Tooltip placement="top" tip="表情包">
              <button
                type="button"
                aria-label="表情包"
                onClick={toggleStickers}
                className={`cursor-pointer w-8 h-8 md:w-7 md:h-7 rounded-lg flex items-center justify-center transition ${
                  stickersOpen
                    ? "bg-primary-400/15"
                    : "hover:bg-gray-300/60 dark:hover:bg-gray-500/40 active:bg-gray-300/80"
                }`}
              >
                <StickerIcon active={stickersOpen} />
              </button>
            </Tooltip>
          )}
          <Tooltip placement="top" tip={t("action.upload")}>
            <div className="cursor-pointer relative w-8 h-8 md:w-7 md:h-7 rounded-lg flex items-center justify-center hover:bg-gray-300/60 dark:hover:bg-gray-500/40 active:bg-gray-300/80 transition">
              <AddIcon className="w-5 h-5 dark:fill-gray-300" />
              <label
                htmlFor="file"
                className="cursor-pointer absolute left-0 top-0 w-full h-full opacity-0"
              >
                <input
                  className="hidden"
                  size={24}
                  ref={fileInputRef}
                  multiple={true}
                  onChange={handleUpload}
                  type="file"
                  name="file"
                  id="file"
                />
              </label>
            </div>
          </Tooltip>
          {sendVisible && (
            <Tooltip placement="top" tip="Send">
              <button
                type="button"
                aria-label="Send"
                onClick={sendMessages.bind(null)}
                className="w-8 h-8 md:w-7 md:h-7 rounded-lg flex items-center justify-center hover:bg-gray-300/60 dark:hover:bg-gray-500/40 active:bg-gray-300/80 transition"
              >
                <SendIcon className="w-5 h-5 cursor-pointer animate-zoomIn dark:fill-gray-300" />
              </button>
            </Tooltip>
          )}
        </>
      )}
    </div>
  );
};
export default Toolbar;
