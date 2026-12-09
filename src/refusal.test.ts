import { ConvexError } from "convex/values";
import { describe, expect, test } from "vitest";
import { refusalOf, uploadRefusalOf } from "./refusal";

const FALLBACK = "Something went wrong. Try again in a moment.";

describe("refusalOf", () => {
  test("a ConvexError with a code and a message keeps both", () => {
    const error = new ConvexError({
      code: "FORBIDDEN",
      message: "Not allowed.",
    });
    expect(refusalOf(error)).toEqual({
      code: "FORBIDDEN",
      message: "Not allowed.",
    });
  });

  test("a ConvexError carrying a string gets the generic message", () => {
    expect(refusalOf(new ConvexError("a string"))).toEqual({
      message: FALLBACK,
    });
  });

  test("a ConvexError whose data has no message keeps the code and the generic message", () => {
    expect(refusalOf(new ConvexError({ code: "CONFLICT" }))).toEqual({
      code: "CONFLICT",
      message: FALLBACK,
    });
  });

  test("a plain Error gets the generic message and never leaks its own", () => {
    expect(refusalOf(new Error("secret internals"))).toEqual({
      message: FALLBACK,
    });
  });

  test("the component's CAPABILITY keeps the capability it names", () => {
    const error = new ConvexError({
      code: "CAPABILITY",
      message: "This store can't give a download link that expires.",
      capability: "expiringLinks",
    });
    expect(refusalOf(error)).toEqual({
      code: "CAPABILITY",
      capability: "expiringLinks",
      message: "This store can't give a download link that expires.",
    });
  });
});

describe("uploadRefusalOf", () => {
  test("a server refusal reads as refusalOf does", () => {
    const error = new ConvexError({ code: "QUOTA", message: "Full." });
    expect(uploadRefusalOf(error)).toEqual({ code: "QUOTA", message: "Full." });
  });

  test("an abort says so", () => {
    const error = new Error("The upload was aborted.");
    error.name = "AbortError";
    expect(uploadRefusalOf(error)).toEqual({
      code: "ABORTED",
      message: "The upload was aborted.",
    });
  });

  test("the hook's own transfer errors are shown as they are", () => {
    expect(uploadRefusalOf(new Error("Upload failed with HTTP 500."))).toEqual({
      message: "Upload failed with HTTP 500.",
    });
    expect(
      uploadRefusalOf(new Error("Network error while uploading.")),
    ).toEqual({ message: "Network error while uploading." });
  });

  test("any other error gets the generic message", () => {
    expect(uploadRefusalOf(new Error("secret internals"))).toEqual({
      message: FALLBACK,
    });
  });
});
