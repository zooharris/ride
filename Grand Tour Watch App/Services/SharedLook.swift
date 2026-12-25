import Foundation
import Security

/// The face and color on show, left in the keychain group the app shares with its complication.
/// (A keychain group needs no registration with Apple, unlike an app group.)
enum SharedLook {
    private static func item() -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "GrandTourLook", kSecAttrAccount as String: "look"]
    }

    static func write(_ look: String) {
        let data = Data(look.utf8)
        let status = SecItemUpdate(item() as CFDictionary, [kSecValueData as String: data] as CFDictionary)
        if status == errSecItemNotFound {
            var add = item()
            add[kSecValueData as String] = data
            add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
            SecItemAdd(add as CFDictionary, nil)
        }
    }
}
