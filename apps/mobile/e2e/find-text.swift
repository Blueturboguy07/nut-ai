// iPad proof helper (e2e/ipad-proof.sh): finds a line of text in a screenshot
// with the Vision text reader, as Maestro cannot read the iPhone app's window
// on the iPad. Text that starts with "=" must be the whole line.
//
//   swift find-text.swift <screenshot.png> <text>
//
// Prints "<x>%,<y>%", the centre of the first line with the text as screen
// percentages (top left is 0%,0%), and exits 0. Exits 1 if no line has it.
import Foundation
import ImageIO
import Vision

let args = CommandLine.arguments
guard args.count == 3,
  let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: args[1]) as CFURL, nil),
  let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
else {
  FileHandle.standardError.write("usage: swift find-text.swift <screenshot.png> <text>\n".data(using: .utf8)!)
  exit(2)
}
let whole = args[2].hasPrefix("=")
let want = (whole ? String(args[2].dropFirst()) : args[2]).lowercased()

let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = false
try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])

for line in request.results ?? [] {
  guard let text = line.topCandidates(1).first?.string else { continue }
  let found = text.trimmingCharacters(in: .whitespaces).lowercased()
  if whole ? found == want : found.contains(want) {
    // Vision's box has its origin at the bottom left, in 0...1.
    let box = line.boundingBox
    print("\(Int((box.midX * 100).rounded()))%,\(Int(((1 - box.midY) * 100).rounded()))%")
    exit(0)
  }
}
exit(1)
