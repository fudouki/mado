import Cocoa
import ImageIO
import JavaScriptCore
import QuickLookUI
import UniformTypeIdentifiers

@objc(PreviewProvider)
final class PreviewProvider: QLPreviewProvider, QLPreviewingController {
    private static let maxRenderBytes = 2_000_000

    func providePreview(for request: QLFilePreviewRequest) async throws -> QLPreviewReply {
        let data = try Data(contentsOf: request.fileURL)
        let source = String(decoding: data, as: UTF8.self)
        let title = request.fileURL.lastPathComponent

        let body: String
        if data.count > Self.maxRenderBytes {
            body = "<p class=\"note\">Large file — shown as plain text.</p><pre>\(Self.escape(source))</pre>"
        } else {
            body = (try? Renderer.render(source)) ?? "<pre>\(Self.escape(source))</pre>"
        }

        let page = LocalImages.collect(from: body, besides: request.fileURL)
        let html = """
        <!doctype html>
        <html\(Look.attributes)><head><meta charset="utf-8"><title>\(Self.escape(title))</title>
        <style>\(Renderer.css)</style></head>
        <body><main class="page"><article class="prose">\(page.html)</article></main></body></html>
        """
        return QLPreviewReply(dataOfContentType: .html, contentSize: CGSize(width: 900, height: 1100)) { reply in
            reply.attachments = page.images
            return Data(html.utf8)
        }
    }

    static func escape(_ s: String) -> String {
        s.replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
    }
}

enum Look {
    static var attributes: String {
        guard
            let home = getpwuid(getuid())?.pointee.pw_dir,
            let saved = try? String(contentsOfFile: String(cString: home) + "/Library/Application Support/com.megu.mado/look", encoding: .utf8)
        else { return "" }
        let lines = saved.split(separator: "\n", maxSplits: 1)
        let words = (lines.first ?? "").split(separator: " ")
        guard words.count == 2, words.allSatisfy({ $0.allSatisfy { $0.isASCII && ($0.isLetter || $0 == "-") } }) else { return "" }
        let own = lines.count == 2 && lines[1].allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber || "-#:;".contains($0)) }) ? " style=\"\(lines[1])\"" : ""
        return " data-theme=\"\(words[0])\" data-theme-base=\"\(words[1])\"\(own)"
    }
}

enum LocalImages {
    private static let maxImages = 60
    private static let maxFileBytes = 40_000_000
    private static let maxPixels = 1640
    private static let keepAsIsBytes = 1_000_000
    private static let source = try! NSRegularExpression(pattern: "(<img\\b[^>]*?\\ssrc=\")([^\"]*)(\")")

    static func collect(from html: String, besides document: URL) -> (html: String, images: [String: QLPreviewReplyAttachment]) {
        let text = html as NSString
        var out = ""
        var end = 0
        var images: [String: QLPreviewReplyAttachment] = [:]
        var ids: [URL: String] = [:]
        for match in source.matches(in: html, range: NSRange(location: 0, length: text.length)) {
            let range = match.range(at: 2)
            guard let file = resolve(text.substring(with: range), besides: document) else { continue }
            if ids[file] == nil, images.count < maxImages, let image = load(file) {
                let id = "image\(images.count)"
                ids[file] = id
                images[id] = image
            }
            guard let id = ids[file] else { continue }
            out += text.substring(with: NSRange(location: end, length: range.location - end)) + "cid:" + id
            end = range.location + range.length
        }
        return (out + text.substring(from: end), images)
    }

    private static func resolve(_ src: String, besides document: URL) -> URL? {
        let plain = src.replacingOccurrences(of: "&#x26;", with: "&").replacingOccurrences(of: "&amp;", with: "&")
        guard !plain.isEmpty, plain.range(of: "^([a-zA-Z][a-zA-Z0-9+.-]*:|//|#)", options: .regularExpression) == nil else { return nil }
        let path = plain.removingPercentEncoding ?? plain
        return path.hasPrefix("/")
            ? URL(fileURLWithPath: path).standardizedFileURL
            : document.deletingLastPathComponent().appendingPathComponent(path).standardizedFileURL
    }

    private static func load(_ file: URL) -> QLPreviewReplyAttachment? {
        guard
            let type = UTType(filenameExtension: file.pathExtension), type.conforms(to: .image),
            let info = try? file.resolvingSymlinksInPath().resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey]),
            info.isRegularFile == true, let size = info.fileSize, size <= maxFileBytes
        else { return nil }
        if size > keepAsIsBytes, type != .svg, type != .gif, let small = shrink(file) {
            return QLPreviewReplyAttachment(data: small.data, contentType: small.type)
        }
        guard let data = try? Data(contentsOf: file) else { return nil }
        return QLPreviewReplyAttachment(data: data, contentType: type)
    }

    private static func shrink(_ file: URL) -> (data: Data, type: UTType)? {
        let options = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: maxPixels,
        ] as CFDictionary
        guard
            let source = CGImageSourceCreateWithURL(file as CFURL, nil),
            let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options)
        else { return nil }
        let opaque = [.none, .noneSkipFirst, .noneSkipLast].contains(image.alphaInfo)
        let type: UTType = opaque ? .jpeg : .png
        let data = NSMutableData()
        guard let out = CGImageDestinationCreateWithData(data, type.identifier as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(out, image, [kCGImageDestinationLossyCompressionQuality: 0.85] as CFDictionary)
        return CGImageDestinationFinalize(out) ? (data as Data, type) : nil
    }
}

enum RenderError: Error {
    case script(String)
}

enum Renderer {
    private static let bundle = Bundle(for: PreviewProvider.self)

    static let css: String = {
        guard let url = bundle.url(forResource: "preview", withExtension: "css") else { return "" }
        return (try? String(contentsOf: url, encoding: .utf8)) ?? ""
    }()

    private static let context: JSContext? = {
        guard
            let url = bundle.url(forResource: "render", withExtension: "js"),
            let script = try? String(contentsOf: url, encoding: .utf8),
            let ctx = JSContext()
        else { return nil }
        ctx.evaluateScript(script)
        return ctx.exception == nil ? ctx : nil
    }()

    private static let lock = NSLock()

    static func render(_ markdown: String) throws -> String {
        lock.lock()
        defer { lock.unlock() }
        guard let ctx = context, let fn = ctx.objectForKeyedSubscript("madoRender") else {
            throw RenderError.script("renderer unavailable")
        }
        ctx.exception = nil
        let result = fn.call(withArguments: [markdown])
        if let exception = ctx.exception {
            throw RenderError.script(exception.toString() ?? "render failed")
        }
        return result?.toString() ?? ""
    }
}
