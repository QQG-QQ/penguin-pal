use super::{ManagerState, Result, Site};
#[cfg(windows)]
use crate::companion_sync_transport::{read_named_credential, write_named_credential};

impl Site {
    #[cfg(windows)]
    fn vault_key(&self) -> String {
        let identity = serde_json::to_vec(self).expect("site fields are strings and a port");
        format!(
            "PenguinPal.Files.{}",
            crate::companion_sync::digest(&identity)
        )
    }

    fn read_password(&self) -> Result<Option<String>> {
        #[cfg(windows)]
        return read_named_credential(&self.vault_key());
        #[cfg(not(windows))]
        Ok(None)
    }

    pub(super) fn store_password(&self, password: &str) -> Result<()> {
        if password.is_empty() || self.fingerprint.is_empty() {
            return Err("请先输入密码并核对指纹。".into());
        }
        #[cfg(windows)]
        return write_named_credential(&self.vault_key(), &self.username, password);
        #[cfg(not(windows))]
        Err("当前系统不支持 Windows 凭据管理器。".into())
    }

    pub(super) fn delete_password(&self) -> Result<()> {
        #[cfg(windows)]
        {
            use windows::{
                core::PCWSTR,
                Win32::{Foundation::ERROR_NOT_FOUND, Security::Credentials::*},
            };
            let target: Vec<u16> = self.vault_key().encode_utf16().chain(Some(0)).collect();
            match unsafe { CredDeleteW(PCWSTR(target.as_ptr()), CRED_TYPE_GENERIC, None) } {
                Ok(()) => (),
                Err(e) if e.code() == ERROR_NOT_FOUND.to_hresult() => (),
                Err(_) => return Err("无法删除 Windows 中的站点密码，请重试。".into()),
            }
        }
        Ok(())
    }
}

impl ManagerState {
    pub(super) fn password_sites(sites: &[Site]) -> Vec<String> {
        sites
            .iter()
            .filter(|s| !s.fingerprint.is_empty() && s.read_password().ok().flatten().is_some())
            .map(|s| s.name.clone())
            .collect()
    }

    pub(super) fn resolve_password(
        &self,
        site: &Site,
        input: String,
        use_saved: bool,
    ) -> Result<String> {
        if !input.is_empty() || !use_saved {
            return Ok(input);
        }
        let _lock = self.book_lock.lock().map_err(|_| "站点列表忙。")?;
        if site.fingerprint.is_empty() || !self.book()?.contains(site) {
            return Err("站点或指纹已变更，请重新输入密码。".into());
        }
        site.read_password()?
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "未找到保存的密码，请重新输入。".into())
    }

    pub(super) fn forget_password(&self, site: &Site) -> Result<()> {
        let _lock = self.book_lock.lock().map_err(|_| "站点列表忙。")?;
        if !self.book()?.contains(site) {
            return Err("已保存的站点已变化。".into());
        }
        site.delete_password()
    }
}
