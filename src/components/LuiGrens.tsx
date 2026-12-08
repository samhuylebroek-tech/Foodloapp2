import { Component, type ReactNode } from "react";

/**
 * M7 — Vangnet voor een later geladen onderdeel (React.lazy): lukt het laden niet (bv. offline),
 * dan een rustige melding in plaats van een foutscherm voor de hele pagina.
 */
export class LuiGrens extends Component<
  { children: ReactNode; melding?: ReactNode },
  { fout: boolean }
> {
  override state = { fout: false };

  static getDerivedStateFromError() {
    return { fout: true };
  }

  override render() {
    if (this.state.fout)
      return (
        <p role="status" className="max-w-xs p-4 text-base text-muted-foreground">
          {this.props.melding ??
            "Dit onderdeel kon niet laden. Probeer het opnieuw als je online bent."}
        </p>
      );
    return this.props.children;
  }
}
