import { describe, it, expect, beforeEach } from "vitest";

describe("PDF Filename Parsing", () => {
  it("should parse exam code and subject code from filename", () => {
    const filename = "112010_2501.pdf";
    const match = filename.match(/^(\d+)_(\d+)\.pdf$/);
    
    expect(match).toBeTruthy();
    expect(match![1]).toBe("112010"); // examCode
    expect(match![2]).toBe("2501"); // subjectCode
  });

  it("should handle invalid filename format", () => {
    const filename = "invalid_filename.pdf";
    const match = filename.match(/^(\d+)_(\d+)\.pdf$/);
    
    expect(match).toBeNull();
  });

  it("should parse multiple valid filenames", () => {
    const filenames = [
      "112010_2501.pdf",
      "113020_3001.pdf",
      "114030_4501.pdf"
    ];
    
    const parsed = filenames.map(filename => {
      const match = filename.match(/^(\d+)_(\d+)\.pdf$/);
      return match ? { examCode: match[1], subjectCode: match[2] } : null;
    });
    
    expect(parsed).toEqual([
      { examCode: "112010", subjectCode: "2501" },
      { examCode: "113020", subjectCode: "3001" },
      { examCode: "114030", subjectCode: "4501" }
    ]);
  });
});
