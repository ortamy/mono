"use client";

import { Sparkles, X, Send } from "lucide-react";
import { useState } from "react";

export default function AiWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<
    { id: string; role: "user" | "assistant"; text: string }[]
  >([
    {
      id: "1",
      role: "assistant",
      text: "Привет! Я AI-консьерж. Задавайте вопросы, и я помогу вам.",
    },
  ]);
  const [input, setInput] = useState("");

  const handleSend = (text: string) => {
    setMessages((prev) => [...prev, { id: Date.now().toString(), role: "user", text }]);
    setInput("");

    // Add assistant response after 1 second
    setTimeout(() => {
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now().toString() + "1",
          role: "assistant",
          text:
            "Спасибо! Я передал ваш вопрос. Менеджер свяжется с вами в течение 15 минут.",
        },
      ]);
    }, 1000);
  };

  return (
    <div className="fixed bottom-6 right-6 z-50">
      {/* Collapsed call button */}
      <button
        onClick={() => setIsOpen(true)}
        className="
          w-12 h-12
          rounded-full
          bg-black/60 backdrop-blur-xl
          border border-white/10
          flex items-center justify-center
          hover:bg-black/80 transition-all duration-300
        "
        aria-label="AI Консьерж"
      >
        <Sparkles className="w-5 h-5 text-white" />
      </button>

      {/* Chat window - appears above the collapsed button */}
      {isOpen && (
        <div
          className="
            fixed
            bottom-24 right-6
            z-50
            w-[340px]
            h-[450px]
            bg-black/60 backdrop-blur-xl
            border border-white/10
            rounded-lg overflow-hidden
            shadow-xl
          "
        >
          {/* Header - title and close button */}
          <div className="p-4 border-b border-white/10">
            <h3 className="font-semibold text-white text-lg">
              AI Консьерж
            </h3>
            <button
              onClick={() => setIsOpen(false)}
              className="
                absolute
                right-3
                top-3
                p-1
                rounded-full
                bg-white/10 hover:bg-white/20
                text-white
                flex items-center justify-center
                line-height-1
              "
              aria-label="Закрыть"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Messages area */}
          <div className="p-4 flex-1 overflow-y-auto space-y-2">
            {messages.map((msg) => {
              return (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === "user" ? "ml-auto" : "mr-auto"} ${msg.role === "user" ? "bg-white text-black rounded-tr-sm" : "bg-white/10 text-white rounded-tl-sm"}`}
                >
                  {msg.text}
                </div>
              );
            })}

            {/* Input container at the bottom */}
            <div
              className="
                flex
                items-center
                gap-2
                rounded-xl
                border
                border-white/10
                bg-white/5
                px-3
                py-2
                mt-2
              "
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Сообщение..."
                className="
                  flex-1
                  bg-transparent
                  text-white
                  rounded-lg
                  focus:outline-none
                  focus:ring-2 focus:ring-white/20
                "
                disabled={input.trim().length === 0}
                aria-label="Сообщение"
              />
              <button
                type="button"
                onClick={() => handleSend(input)}
                className="
                  w-10 h-10
                  rounded-full
                  bg-white
                  flex items-center justify-center
                  text-black
                  hover:bg-gray-200
                  transition-colors
                  disabled={input.trim().length === 0}
                "
                disabled={input.trim().length === 0}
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