const LoadingSpinner = ({ message }) => (
  <div
    role="status"
    aria-live="polite"
    className="flex flex-col items-center justify-center gap-3 py-10 text-center"
  >
    <span
      aria-hidden="true"
      className="size-8 animate-spin rounded-full border-4 border-[#BDDDFC] border-r-[#88BDF2] border-t-[#6A89A7]"
    />
    {message ? (
      <span className="text-sm text-[#384959]">{message}</span>
    ) : (
      <span className="sr-only">Loading...</span>
    )}
  </div>
);

export default LoadingSpinner;
