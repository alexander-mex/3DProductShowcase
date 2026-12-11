export default function NotFound() {
  return (
    <main className="w-screen h-screen overflow-hidden bg-[#080a0f]">
      <iframe
        src="/404.html"
        title="404 - Page Not Found"
        className="w-full h-full border-0 block"
      />
    </main>
  );
}
