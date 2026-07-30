import { fireEvent, render, screen } from "@testing-library/react";
import { NoteEditor, type NoteDraft } from "./NoteEditor";

describe("note editor notification setting", () => {
  it("defaults new todos to not showing in the Android notification", () => {
    let saved: NoteDraft | undefined;
    render(
      <NoteEditor
        note={null}
        kind="todo"
        onCancel={() => undefined}
        onSave={(draft) => {
          saved = draft;
        }}
      />
    );

    const toggle = screen.getByRole("checkbox", {
      name: "常驻手机通知栏"
    });
    expect(toggle).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(saved?.showInNotification).toBe(false);
  });

  it("saves an explicitly selected todo for the Android notification", () => {
    let saved: NoteDraft | undefined;
    render(
      <NoteEditor
        note={null}
        kind="todo"
        onCancel={() => undefined}
        onSave={(draft) => {
          saved = draft;
        }}
      />
    );

    fireEvent.click(
      screen.getByRole("checkbox", { name: "常驻手机通知栏" })
    );
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(saved?.showInNotification).toBe(true);
  });

  it("does not expose notification pinning for journal notes", () => {
    render(
      <NoteEditor
        note={null}
        kind="note"
        onCancel={() => undefined}
        onSave={() => undefined}
      />
    );
    expect(
      screen.queryByRole("checkbox", { name: "常驻手机通知栏" })
    ).not.toBeInTheDocument();
  });

  it("saves a monthly recurring todo with its day and time", () => {
    let saved: NoteDraft | undefined;
    render(
      <NoteEditor
        note={null}
        kind="todo"
        onCancel={() => undefined}
        onSave={(draft) => {
          saved = draft;
        }}
      />
    );

    fireEvent.click(screen.getByRole("radio", { name: "每月" }));
    fireEvent.change(screen.getByLabelText("日期"), {
      target: { value: "28" }
    });
    fireEvent.change(screen.getByLabelText("时间"), {
      target: { value: "07:45" }
    });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(saved?.recurrence).toMatchObject({
      frequency: "monthly",
      day: 28,
      hour: 7,
      minute: 45
    });
    expect(saved?.targetAt).not.toBe("");
  });

  it("keeps recurrence controls out of journal notes", () => {
    render(
      <NoteEditor
        note={null}
        kind="note"
        onCancel={() => undefined}
        onSave={() => undefined}
      />
    );

    expect(
      screen.queryByRole("radiogroup", { name: "周期待办" })
    ).not.toBeInTheDocument();
  });
});
