import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex min-h-14 items-center justify-center gap-2 whitespace-normal text-center leading-tight rounded-[1.75rem] hyphens-auto text-base font-semibold cursor-pointer select-none transition-[color,background-color,transform,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98] [&_svg]:pointer-events-none [&_svg]:size-5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-zacht hover:bg-primary/90 active:bg-primary/85",
        destructive:
          "bg-destructive text-destructive-foreground shadow-zacht hover:bg-destructive/90",
        outline:
          "border-2 border-border bg-card text-foreground hover:bg-muted hover:text-foreground active:bg-muted",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80 active:bg-secondary/70",
        inkt: "bg-inkt text-inkt-foreground shadow-zacht hover:bg-inkt/90",
        zacht: "bg-card text-foreground shadow-zacht ring-1 ring-border hover:bg-muted",
        ghost: "hover:bg-muted hover:text-foreground active:bg-muted",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "min-h-14 px-6 py-2",
        sm: "min-h-12 px-4 py-1.5 text-[0.95rem]",
        lg: "min-h-14 px-8 py-2",
        icon: "size-12 min-h-12 shrink-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

/**
 * M7 (WCAG 1.4.4): een vaste hoogte ("h-12", "h-14") op een knop met tekst wordt een minimale
 * hoogte. Bij grote tekst (200 %) slaat de tekst om; met een vaste hoogte liep ze dan buiten de
 * knop ("Zet ze / op mijn / lijst" boven en onder de rand). Pictogramknoppen houden hun maat.
 */
export function groeiendeHoogte(className: string | undefined): string | undefined {
  return className?.replace(/(^|\s)h-(\d+(?:\.\d+)?|\[[^\]\s]+\])(?=\s|$)/g, "$1min-h-$2");
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    const klassen = size === "icon" ? className : groeiendeHoogte(className);
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className: klassen }))}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
