import useSocketStatus from "../hooks/useSocketStatus";

const statusStyles = {
  connected: {
    label: "Connected",
    dot: "bg-emerald-500",
    text: "text-emerald-700",
  },
  connecting: {
    label: "Connecting",
    dot: "bg-amber-500",
    text: "text-amber-700",
  },
  disconnected: {
    label: "Disconnected",
    dot: "bg-slate-400",
    text: "text-slate-600",
  },
};

const SocketStatus = () => {
  const status = useSocketStatus();
  const { label, dot, text } = statusStyles[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-medium ${text}`}
      role="status"
      aria-live="polite"
    >
      <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
      {label}
    </span>
  );
};

export default SocketStatus;
