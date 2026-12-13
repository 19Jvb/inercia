import { SAMPLE } from "@/app/product-preview";
import { calendarView } from "@/lib/telegram-bot";

// The bot's real history message for the landing's sample habit: its stats and the month as a keyboard. A picture,
// hidden from assistive tech (the caption says what it is) and without controls.
const view = calendarView(
  { habit_id: "ejemplo", name: SAMPLE.name, color: SAMPLE.color, description: null, weekly_target: 7, days: SAMPLE.marked, today: SAMPLE.today },
  SAMPLE.today.slice(0, 7),
);
const rows = view.reply_markup?.inline_keyboard ?? [];
const COLUMNS: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2", 7: "grid-cols-7" };

export function TelegramPreview() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-1.5 rounded-[3px] madera p-4 sm:p-5">
      <p className="max-w-[85%] rounded-[10px] rounded-bl-[3px] bg-white px-3 py-2 text-sm leading-snug whitespace-pre-line text-tinta">
        {view.text}
      </p>
      <div className="flex flex-col gap-1">
        {rows.map((row, r) => (
          <div key={r} className={`grid gap-1 ${COLUMNS[row.length] ?? "grid-flow-col"}`}>
            {row.map((key, k) => (
              <span
                key={k}
                className="flex h-9 min-w-0 items-center justify-center rounded-[6px] bg-tiza px-0.5 text-xs font-semibold whitespace-nowrap text-tinta"
              >
                {key.text}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
