import Foundation
import Vision
import CoreImage
import AppKit

let context = CIContext(options: [.cacheIntermediates: false])
for name in CommandLine.arguments.dropFirst() {
  let url = URL(fileURLWithPath: name)
  let request = VNGenerateForegroundInstanceMaskRequest()
  let handler = VNImageRequestHandler(url: url)
  do {
    try handler.perform([request])
    guard let result = request.results?.first else { throw NSError(domain: "No object", code:1) }
    let mask = try result.generateScaledMaskForImage(forInstances: result.allInstances, from: handler)
    let target = URL(fileURLWithPath: url.deletingLastPathComponent().path).appendingPathComponent(url.deletingPathExtension().lastPathComponent + "-alpha.png")
    try context.writePNGRepresentation(of: CIImage(cvPixelBuffer:mask), to:target, format:.L8,colorSpace:CGColorSpaceCreateDeviceGray())
    print(url.lastPathComponent,result.allInstances)
  } catch {
    FileHandle.standardError.write(Data("Foreground mask failed for \(name): \(error)\n".utf8))
    exit(1)
  }
}
