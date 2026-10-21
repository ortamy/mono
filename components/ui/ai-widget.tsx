"use client";

import { Sparkles } from "lucide-react";
import { useState } from "react";

export default function AiWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<
    { id: string; role: "user" | "assistant"; text: string }[]
  >([]);

  const handleSend = (text: string) => {
    setMessages((prev) => [...prev, { id: Date.now().toString(), role: "user", text }]);
    // Add assistant response after 1 second
    setTimeout(() => {
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now().toString() + "1",
          role: "assistant",
          text: "Спасибо! Я передал ваш вопрос Артему, он ответит в течение 15 минут",
        },
      ]);
    }, 1000);
  };

  return (
    <div className="fixed bottom-6 right-6 z-50">
      {/* Collapsed button */}
      <button
        onClick={() => setOpen(true)}
        className="
          w-14 h-14
          rounded-full
          bg-white/10 backdrop-blur-md border border-white/20 text-white shadow-lg
          hover:bg-white/20 transition-all duration-300
        "
        aria-label="AI Консьерж"
      >
        <Sparkles className="w-6 h-6" />
      </button>

      {/* Chat window */}
      {open && (
        <div
          className="
            fixed
            bottom-24 right-6
            w-80
            h-96
            bg-black/60 backdrop-blur-xl border border-white/10 rounded-2xl
            shadow-2xl overflow-hidden
            transition-all duration-300
          "
        >
          <div className="p-4 border-b border-white/10">
            <h3 className="font-medium text-white text-sm tracking-wider">
              AI Консьерж
            </h3>
            <button
              onClick={() => setOpen(false)}
              className="ml-auto text-white/60 hover:text-white text-sm"
              aria-label="Закрыть"
            >
              X
            </button>
          </div>

          <div className="p-4 h-64 overflow-y-auto space-y-2">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className="
                  max-w-[260px]
                  px-3 py-2 rounded-lg
                  {msg.role === 'user' ? 'float-right bg-white/10 text-white' : 'float-left bg-white/5 text-white'}
                "
              >
                {msg.text}
              </div>
            ))}

            {open && messages.length > 0 ? null : (
              <p className="text-white/50 text-xs italic">Напишите сообщение...</p>
            )}
          </div>

          <div className="p-4 border-t border-white/10">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const target = e.currentTarget as HTMLFormElement;
                const inputs = target.querySelectorAll('input');
                const input = inputs.length > 0 ? (inputs[0] as HTMLInputElement) : null;
                if (input?.value.trim()) {
                  handleSend(input.value);
                  input.value = "";
                }
              }}
            >
              <input
                type="text"
                placeholder="Сообщение..."
                className="
                  w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2
                  text-white placeholder-white/40 focus:outline-none focus:border-white/20
                  transition-colors
                "
                required
              />
              <button
                type="submit"
                className="
                  ml-2 bg-white/10 hover:bg-white/20 rounded-lg px-3 py-2
                  text-white text-sm transition-all
                "
              >
                Отправить
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}