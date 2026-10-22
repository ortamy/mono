"use client";

import { useState } from "react";
import { Sparkles, X, Send } from "lucide-react";

const QUICK_REPLIES = ["Узнать цены", "Посмотреть демо", "Записаться на созвон"];

export default function AiWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<{ id: string; role: "user" | "assistant"; text: string }[]>([
    {
      id: "1",
      role: "assistant",
      text: "Привет! Я AI-консьерж. Задавайте вопросы, и я помогу вам.",
    },
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [showQuickReplies, setShowQuickReplies] = useState(true);

  const handleSend = (text: string) => {
    if (!text.trim()) return;
    
    setMessages((prev) => [...prev, { id: Date.now().toString(), role: "user", text }]);
    setInput("");
    setIsLoading(true);
    setShowQuickReplies(false);

    // Заглушка вместо реального API
    setTimeout(() => {
      setMessages((prev) => [
        ...prev,
        { id: Date.now().toString() + "1", role: "assistant", text: "Я передал ваш вопрос менеджеру. Он свяжется с вами в Telegram в течение 15 минут." },
      ]);
      setIsLoading(false);
    }, 1000);
  };

  return (
    <div className="fixed bottom-6 right-6 z-50">
      {/* Кнопка вызова */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="w-12 h-12 rounded-full bg-black/60 backdrop-blur-xl border border-white/10 flex items-center justify-center hover:bg-black/80 transition-all duration-300"
          aria-label="AI Консьерж"
        >
          <Sparkles className="w-5 h-5 text-white" />
        </button>
      )}

      {/* Окно чата */}
      {isOpen && (
        <div className="fixed bottom-24 right-6 z-50 w-[340px] h-[450px] bg-black/40 backdrop-blur-3xl border border-white/20 rounded-2xl overflow-hidden shadow-2xl flex flex-col">
          {/* Шапка */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 relative">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></div>
              <span className="font-medium text-sm text-white">AI Консьерж</span>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              className="text-neutral-400 hover:text-white p-1"
              aria-label="Закрыть"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Сообщения */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 flex flex-col">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={
                  msg.role === "user"
                    ? "bg-white text-black rounded-2xl rounded-tr-sm px-4 py-2.5 max-w-[85%] text-sm ml-auto"
                    : "bg-white/10 text-white rounded-2xl rounded-tl-sm px-4 py-2.5 max-w-[85%] text-sm mr-auto"
                }
              >
                {msg.text}
              </div>
            ))}

            {/* Быстрые кнопки */}
            {showQuickReplies && (
              <div className="flex flex-wrap gap-2 mt-2">
                {QUICK_REPLIES.map((reply) => (
                  <button
                    key={reply}
                    onClick={() => handleSend(reply)}
                    className="border border-white/20 rounded-full px-3 py-1 text-xs text-white hover:bg-white/10 transition-colors text-left"
                  >
                    {reply}
                  </button>
                ))}
              </div>
            )}

            {/* Индикатор набора */}
            {isLoading && (
              <div className="flex items-center gap-1 text-xs text-neutral-400 mr-auto bg-white/10 px-4 py-3 rounded-2xl rounded-tl-sm">
                <span className="w-1.5 h-1.5 rounded-full bg-neutral-400 animate-pulse"></span>
                <span className="w-1.5 h-1.5 rounded-full bg-neutral-400 animate-pulse" style={{ animationDelay: '0.2s' }}></span>
                <span className="w-1.5 h-1.5 rounded-full bg-neutral-400 animate-pulse" style={{ animationDelay: '0.4s' }}></span>
              </div>
            )}
          </div>

          {/* Инпут */}
          <div className="p-3 border-t border-white/10 bg-black/20">
            <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-xl px-3 py-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSend(input)}
                placeholder="Сообщение..."
                className="flex-1 bg-transparent text-sm text-white placeholder-neutral-500 outline-none"
              />
              <button
                type="button"
                onClick={() => handleSend(input)}
                disabled={!input.trim() || isLoading}
                className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center hover:bg-gray-200 transition-colors disabled:opacity-50"
                aria-label="Отправить"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}