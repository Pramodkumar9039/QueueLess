import { useNavigate } from "react-router-dom";

const NotFound = () => {
  const navigate = useNavigate();

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F4F7FC] px-4 py-8">
      <section className="w-full max-w-md rounded-xl border border-[#E5EBF3] bg-white p-8 text-center shadow-sm sm:p-10">
        <p className="text-sm font-bold tracking-widest text-[#1768F2]">404</p>
        <h1 className="mt-2 text-2xl font-bold text-[#101D3A] sm:text-3xl">
          Page not found
        </h1>
        <p className="mt-3 text-sm leading-6 text-[#52647E]">
          Oops! The page you're looking for doesn't exist.
        </p>
        <button
          type="button"
          onClick={() => navigate("/")}
          className="mt-6 rounded-lg bg-[#1768F2] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#1256CF]"
        >
          Back to Home
        </button>
      </section>
    </main>
  );
};

export default NotFound;
