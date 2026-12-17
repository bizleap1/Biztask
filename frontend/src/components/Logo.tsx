export default function Logo({ className = 'h-8 w-auto object-contain select-none' }: { className?: string }) {
  return (
    <img
      src="/bizleap-logo-light.png"
      alt="BizLeap"
      className={className}
    />
  );
}
